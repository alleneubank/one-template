#!/usr/bin/env bun

// Proves the template works: static checks, then tests/*.one.test.ts against the
// app on the web, an iOS simulator, and an Android emulator.
//
//   bun run verify                  every leg
//   bun run verify static web       only the named legs
//
// The web leg tests the dev server that `silo up` starts, which needs a running
// Docker engine. Each native leg builds the app, creates its own simulator or
// emulator, and removes it afterwards.
// Screenshots go to apps/app/.one/captures/ and logs to tmp/verify/.

import { mkdirSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir, platform as hostPlatform, arch as hostArch } from 'node:os'
import { join } from 'node:path'
import { appIdentity } from '../apps/app/app.identity'

const LEGS = ['static', 'web', 'ios', 'android'] as const
type Leg = (typeof LEGS)[number]

const MINUTE_MS = 60_000
const STATIC_TIMEOUT_MS = 20 * MINUTE_MS
const DEV_SERVER_TIMEOUT_MS = 5 * MINUTE_MS
const NATIVE_BUILD_TIMEOUT_MS = 30 * MINUTE_MS
const DEVICE_BOOT_TIMEOUT_MS = 20 * MINUTE_MS
const INSTALL_TIMEOUT_MS = 5 * MINUTE_MS
const APP_TEST_TIMEOUT_MS = 5 * MINUTE_MS
const POLL_INTERVAL_MS = 2_000

const root = join(import.meta.dirname, '..')
const appDir = join(root, 'apps', 'app')
const outDir = join(root, 'tmp', 'verify')
const runId = `${process.pid}-${Date.now().toString(36)}`

type Cleanup = { what: string; run: () => Promise<void> }
const cleanups: Cleanup[] = []

type RunOptions = {
  cwd?: string
  env?: Record<string, string | undefined>
  timeoutMs: number
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function log(message: string): void {
  console.log(`\n[verify] ${message}`)
}

// Runs a command with inherited output; a non-zero exit is a failed check.
async function run(cmd: readonly string[], options: RunOptions): Promise<void> {
  const proc = Bun.spawn([...cmd], {
    cwd: options.cwd ?? root,
    env: { ...process.env, ...options.env },
    stdio: ['ignore', 'inherit', 'inherit'],
    timeout: options.timeoutMs,
  })
  const code = await proc.exited
  if (code !== 0) {
    throw new Error(
      `${cmd.join(' ')} exited with ${code}${proc.signalCode ? ` (${proc.signalCode})` : ''}`,
    )
  }
}

async function capture(cmd: readonly string[], options: RunOptions): Promise<string> {
  const proc = Bun.spawn([...cmd], {
    cwd: options.cwd ?? root,
    env: { ...process.env, ...options.env },
    stdio: ['ignore', 'pipe', 'inherit'],
    timeout: options.timeoutMs,
  })
  const [stdout, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited])
  if (code !== 0) throw new Error(`${cmd.join(' ')} exited with ${code}`)
  return stdout
}

async function waitFor(
  what: string,
  timeoutMs: number,
  ready: () => Promise<boolean>,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!(await ready())) {
    if (Date.now() > deadline)
      throw new Error(`timed out after ${timeoutMs / 1000}s waiting for ${what}`)
    await Bun.sleep(POLL_INTERVAL_MS)
  }
}

function parseLegs(args: readonly string[]): readonly Leg[] {
  const unknown = args.filter((arg) => !(LEGS as readonly string[]).includes(arg))
  if (unknown.length > 0) {
    throw new Error(`unknown argument ${unknown.join(', ')}; choose legs from ${LEGS.join(', ')}`)
  }
  return args.length === 0 ? LEGS : LEGS.filter((leg) => args.includes(leg))
}

async function verifyStatic(): Promise<void> {
  for (const script of ['check', 'test', 'knip', 'jscpd', 'build']) {
    log(`static: bun run ${script}`)
    await run(['bun', 'run', script], { timeoutMs: STATIC_TIMEOUT_MS })
  }
}

// silo writes the ports it assigned to this worktree into .localnet.env.
function readSiloEnv(): Record<string, string> {
  const entries = readFileSync(join(root, '.localnet.env'), 'utf8')
    .split('\n')
    .map((line) => line.replace(/^export\s+/, '').trim())
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => {
      const at = line.indexOf('=')
      return [line.slice(0, at), line.slice(at + 1).replace(/^["']|["']$/g, '')] as const
    })
  return Object.fromEntries(entries)
}

async function devServerReady(port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://localhost:${port}/status`, {
      signal: AbortSignal.timeout(3_000),
    })
    return response.ok
  } catch {
    return false
  }
}

// `silo up` stays in the foreground while Tilt runs, so it runs as a child
// that `silo down` stops.
async function startDevServer(): Promise<number> {
  log('dev server: silo up')
  const silo = Bun.spawn(['silo', 'up'], {
    cwd: root,
    stdout: Bun.file(join(outDir, 'silo-up.log')),
    stderr: 'inherit',
  })
  cleanups.push({
    what: 'silo stack',
    run: async () => {
      await run(['silo', 'down'], { timeoutMs: 2 * MINUTE_MS })
      await run(['silo', 'down', '--clean'], { timeoutMs: 2 * MINUTE_MS })
      await silo.exited
    },
  })

  let port = 0
  await waitFor(
    'silo to assign WEB_PORT and the dev server to start',
    DEV_SERVER_TIMEOUT_MS,
    async () => {
      if (silo.exitCode !== null) throw new Error(`silo up exited with ${silo.exitCode}`)
      if (!existsSync(join(root, '.localnet.env'))) return false
      port = Number(readSiloEnv().WEB_PORT)
      return Number.isInteger(port) && port > 0 && (await devServerReady(port))
    },
  )
  log(`dev server: ready on http://localhost:${port}`)
  return port
}

// Runs tests/*.one.test.ts against the app on one target. The tests save their
// screenshots under apps/app/.one/captures/<target>/.
function testApp(target: string, options: readonly string[], env?: RunOptions['env']) {
  log(`${target}: one test`)
  return run(['one', 'test', '--target', target, ...options], {
    cwd: appDir,
    ...(env && { env }),
    timeoutMs: APP_TEST_TIMEOUT_MS,
  })
}

function buildApp(target: string, env: RunOptions['env']): Promise<void> {
  log(`${target}: one build`)
  return run(['one', 'build', '--target', target], {
    cwd: appDir,
    env,
    timeoutMs: NATIVE_BUILD_TIMEOUT_MS,
  })
}

type SimctlRuntime = {
  identifier: string
  platform: string
  version: string
  isAvailable: boolean
  supportedDeviceTypes: { identifier: string; name: string; productFamily: string }[]
}

function compareVersions(a: string, b: string): number {
  const left = a.split('.').map(Number)
  const right = b.split('.').map(Number)
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0)
    if (difference !== 0) return difference
  }
  return 0
}

type SimctlDeviceType = { identifier: string; name: string; minRuntimeVersionString: string }

function newest<T>(items: readonly T[], version: (item: T) => string): T | undefined {
  return items.reduce<T | undefined>(
    (best, item) =>
      best === undefined || compareVersions(version(item), version(best)) > 0 ? item : best,
    undefined,
  )
}

// `xcrun simctl bootstatus -b` can exit 0 even when boot ends in a failed
// terminal state (for example Status=3, Data Migration Failed). CoreSimulator
// reports Status=4294967295 (UINT32_MAX) when boot succeeds.
async function bootSimulator(udid: string): Promise<void> {
  const cmd = ['xcrun', 'simctl', 'bootstatus', udid, '-b'] as const
  const proc = Bun.spawn([...cmd], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: DEVICE_BOOT_TIMEOUT_MS,
  })
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  if (stdout) process.stdout.write(stdout)
  if (stderr) process.stderr.write(stderr)
  if (code !== 0) {
    throw new Error(
      `${cmd.join(' ')} exited with ${code}${proc.signalCode ? ` (${proc.signalCode})` : ''}`,
    )
  }
  const output = `${stdout}\n${stderr}`
  const failed =
    /Status=(?!4294967295\b)(\d+),\s*isTerminal=YES\b[^\r\n]*(?:\r?\n[ \t]*([^\r\n]+))?/.exec(
      output,
    )
  if (failed) {
    const detail = failed[2]?.trim()
    throw new Error(
      `simulator ${udid} failed to boot: ${detail ? `${detail} (Status=${failed[1]})` : `Status=${failed[1]}`}`,
    )
  }
  if (output.includes('Data Migration Failed')) {
    throw new Error(`simulator ${udid} failed to boot: Data Migration Failed`)
  }
}

async function createSimulator(): Promise<string> {
  const { runtimes, devicetypes } = JSON.parse(
    await capture(['xcrun', 'simctl', 'list', '--json', 'runtimes', 'devicetypes'], {
      timeoutMs: MINUTE_MS,
    }),
  ) as { runtimes: SimctlRuntime[]; devicetypes: SimctlDeviceType[] }
  const iosRuntimes = runtimes.filter(
    (candidate) => candidate.platform === 'iOS' && candidate.isAvailable,
  )
  // Skip device-specific single-model runtimes (for example iOS-27-2-iPhone19-4)
  // when a general multi-device runtime is available.
  const generalRuntimes = iosRuntimes.filter(
    (candidate) => candidate.supportedDeviceTypes.length > 1,
  )
  const runtime = newest(
    generalRuntimes.length > 0 ? generalRuntimes : iosRuntimes,
    (candidate) => candidate.version,
  )
  if (!runtime) throw new Error('no iOS simulator runtime is installed; install one in Xcode')
  // The newest iPhone this runtime supports: the one with the highest minimum runtime.
  const supported = new Set(
    runtime.supportedDeviceTypes
      .filter((type) => type.productFamily === 'iPhone')
      .map((type) => type.identifier),
  )
  const deviceType = newest(
    devicetypes.filter((type) => supported.has(type.identifier)),
    (type) => type.minRuntimeVersionString,
  )
  if (!deviceType) throw new Error(`runtime ${runtime.identifier} supports no iPhone`)

  const name = `verify-${runId}`
  const udid = (
    await capture(['xcrun', 'simctl', 'create', name, deviceType.identifier, runtime.identifier], {
      timeoutMs: 2 * MINUTE_MS,
    })
  ).trim()
  cleanups.push({
    what: `simulator ${udid}`,
    run: async () => {
      await run(['xcrun', 'simctl', 'shutdown', udid], { timeoutMs: 2 * MINUTE_MS }).catch(() => {
        // a simulator that never booted has nothing to shut down
      })
      await run(['xcrun', 'simctl', 'delete', udid], { timeoutMs: 2 * MINUTE_MS })
    },
  })
  log(
    `ios: created simulator ${name} (${deviceType.name}, iOS ${runtime.version}, ${runtime.identifier}) ${udid}`,
  )
  await bootSimulator(udid)
  return udid
}

async function verifyWeb(): Promise<void> {
  const port = await startDevServer()
  await testApp('web', ['--url', `http://localhost:${port}`])
}

async function verifyIos(): Promise<void> {
  if (hostPlatform() !== 'darwin') throw new Error('the ios leg needs macOS with Xcode')
  await buildApp('ios-simulator', { APP_DIAGNOSTICS: '1' })
  const udid = await createSimulator()
  const app = join(appDir, '.one', 'native', 'ios-simulator', `${appIdentity.name}.app`)
  // `one test --app` gives up on the install after two minutes and on
  // `simctl launch` after 30 seconds, both of which a new simulator on a CI
  // runner can exceed. Install and warm the first launch here before `one test`
  // relaunches the app.
  await run(['xcrun', 'simctl', 'install', udid, app], { timeoutMs: INSTALL_TIMEOUT_MS })
  await run(['xcrun', 'simctl', 'launch', udid, appIdentity.id], { timeoutMs: INSTALL_TIMEOUT_MS })
  await testApp('ios', ['--device', udid, '--bundle-id', appIdentity.id])
}

function androidSdk(): string {
  const sdk =
    process.env.ANDROID_HOME ??
    process.env.ANDROID_SDK_ROOT ??
    (hostPlatform() === 'darwin' ? join(homedir(), 'Library', 'Android', 'sdk') : undefined)
  if (!sdk || !existsSync(sdk)) throw new Error('set ANDROID_HOME to an Android SDK')
  return sdk
}

// The newest installed google_apis image for this host's CPU, unless
// VERIFY_ANDROID_IMAGE names one (for example system-images;android-35;google_apis;x86_64).
function androidImage(sdk: string): string {
  const configured = process.env.VERIFY_ANDROID_IMAGE
  if (configured) return configured
  const abi = hostArch() === 'arm64' ? 'arm64-v8a' : 'x86_64'
  const imagesDir = join(sdk, 'system-images')
  const levels = existsSync(imagesDir)
    ? readdirSync(imagesDir).filter((level) =>
        existsSync(join(imagesDir, level, 'google_apis', abi)),
      )
    : []
  // Directories are named android-<API level>.
  const level = newest(levels, (name) => name.replace(/\D/g, ''))
  if (!level) {
    throw new Error(
      `no google_apis ${abi} system image under ${imagesDir}; install one with sdkmanager`,
    )
  }
  return `system-images;${level};google_apis;${abi}`
}

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
  })
}

// An emulator takes an even console port and the adb port after it.
async function freeEmulatorPort(): Promise<number> {
  for (let port = 5600; port <= 5680; port += 2) {
    if ((await portFree(port)) && (await portFree(port + 1))) return port
  }
  throw new Error('no free emulator port pair in 5600-5681')
}

async function createEmulator(sdk: string): Promise<string> {
  const image = androidImage(sdk)
  const avdHome = join(outDir, 'avd')
  const env = { ANDROID_HOME: sdk, ANDROID_AVD_HOME: avdHome }
  const name = `verify-${runId}`
  const adb = join(sdk, 'platform-tools', 'adb')
  mkdirSync(avdHome, { recursive: true })

  const avdmanager = join(sdk, 'cmdline-tools', 'latest', 'bin', 'avdmanager')
  log(`android: creating emulator ${name} from ${image}`)
  const create = Bun.spawn(
    [avdmanager, 'create', 'avd', '--name', name, '--package', image, '--device', 'pixel_7'],
    {
      env: { ...process.env, ...env },
      stdin: new Blob(['no\n']),
      stdout: 'inherit',
      stderr: 'inherit',
      timeout: 5 * MINUTE_MS,
    },
  )
  if ((await create.exited) !== 0) throw new Error(`avdmanager create avd ${name} failed`)
  cleanups.push({
    what: `AVD ${name}`,
    run: async () => {
      rmSync(join(avdHome, `${name}.avd`), { recursive: true, force: true })
      rmSync(join(avdHome, `${name}.ini`), { force: true })
    },
  })

  const port = await freeEmulatorPort()
  const serial = `emulator-${port}`
  const emulator = Bun.spawn(
    [
      join(sdk, 'emulator', 'emulator'),
      '-avd',
      name,
      '-port',
      String(port),
      '-no-window',
      '-no-snapshot',
      '-no-audio',
      '-no-boot-anim',
      '-gpu',
      'swiftshader_indirect',
    ],
    {
      env: { ...process.env, ...env },
      stdout: Bun.file(join(outDir, 'android-emulator.log')),
      stderr: 'inherit',
    },
  )
  cleanups.push({
    what: `emulator ${serial}`,
    run: async () => {
      await run([adb, '-s', serial, 'emu', 'kill'], { timeoutMs: MINUTE_MS }).catch(() => {
        // the console may already be gone; the process kill below still applies
      })
      const exited = await Promise.race([emulator.exited, Bun.sleep(MINUTE_MS).then(() => null)])
      if (exited === null) emulator.kill('SIGKILL')
      await emulator.exited
    },
  })

  log(`android: booting ${serial}`)
  await waitFor(`${serial} to finish booting`, DEVICE_BOOT_TIMEOUT_MS, async () => {
    if (emulator.exitCode !== null) throw new Error(`emulator exited with ${emulator.exitCode}`)
    const proc = Bun.spawn([adb, '-s', serial, 'shell', 'getprop', 'sys.boot_completed'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 10_000,
    })
    const output = await new Response(proc.stdout).text()
    await proc.exited
    return output.trim() === '1'
  })
  return serial
}

async function verifyAndroid(): Promise<void> {
  const sdk = androidSdk()
  const target = hostArch() === 'arm64' ? 'android' : 'android-x86_64'
  const platformTools = join(sdk, 'platform-tools')
  await buildApp(target, { ANDROID_HOME: sdk })
  const serial = await createEmulator(sdk)
  // `one test --app` gives the install 30 seconds, too few on a loaded host.
  const apk = join(appDir, '.one', 'native', target, 'app.apk')
  await run([join(platformTools, 'adb'), '-s', serial, 'install', '-r', apk], {
    timeoutMs: INSTALL_TIMEOUT_MS,
  })
  await testApp('android', ['--device', serial, '--bundle-id', appIdentity.id], {
    PATH: `${platformTools}:${process.env.PATH}`,
  })
}

async function cleanUp(): Promise<boolean> {
  let clean = true
  // Undo in reverse order of setup.
  for (const cleanup of cleanups.toReversed()) {
    try {
      await cleanup.run()
    } catch (error) {
      clean = false
      console.error(`[verify] cleanup of ${cleanup.what} failed: ${errorMessage(error)}`)
    }
  }
  return clean
}

async function main(): Promise<void> {
  const legs = parseLegs(process.argv.slice(2))
  mkdirSync(outDir, { recursive: true })
  log(`legs: ${legs.join(', ')}; logs in ${outDir}`)

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void cleanUp().finally(() => process.exit(130))
    })
  }

  let failure: unknown
  try {
    if (legs.includes('static')) await verifyStatic()
    if (legs.includes('web')) await verifyWeb()
    if (legs.includes('ios')) await verifyIos()
    if (legs.includes('android')) await verifyAndroid()
  } catch (error) {
    failure = error
  }
  const clean = await cleanUp()

  if (failure !== undefined) {
    console.error(`\n[verify] FAILED: ${errorMessage(failure)}`)
    process.exit(1)
  }
  if (!clean) {
    console.error('\n[verify] legs passed, but cleanup failed; see the errors above')
    process.exit(1)
  }
  log(`passed: ${legs.join(', ')}`)
}

await main()
