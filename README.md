# one-template

A [One](https://onestack.dev) app template for web, iOS, and Android, built on
[typescript-template](https://github.com/alleneubank/typescript-template). The
app in `apps/app` uses One 3.28: HTML and CSS that One draws in the browser and
in its own native apps, without React Native. Bun 1.5.0 installs, runs,
tests, type checks, lints, formats, and publishes. silo and Tilt run the dev
server, `bun run verify` drives the app on each platform, and mise pins the
toolchain.

## Getting started

Create a repository from this template and clone it. Start Docker (OrbStack on
macOS), which silo needs. Install [mise](https://mise.jdx.dev) and
[activate it in your shell](https://mise.jdx.dev/getting-started.html), so that
`bun`, `silo`, and `lefthook` below are the pinned versions. Without activation,
put `mise exec --` before each command.

```sh
mise trust
mise install --locked
bun install
bun run setup      # prompts for the package scope, app name, and app id
bun install        # relink workspace packages under the new scope
lefthook install   # turn on the Git hooks
bun run verify static web
```

`setup` replaces the `@template` scope across every manifest and source file,
and writes the app name (Xcode project and Android app name, for example
`MyApp`) and the app id (iOS bundle id and Android application id, for example
`com.myorg.myapp`) into `apps/app/app.identity.ts`. It does not rewrite
`bun.lock` or the links already in `node_modules`, so `check` and `test` cannot
resolve the renamed packages until `bun install` runs again. It does not touch
the root `package.json` `name` or this README. Update those by hand, and replace
or delete `LICENSE`, which covers the template rather than whatever you build
from it.

`verify static web` runs every check and then opens the app in a browser. Run
`bun run verify` for iOS and Android too, once your machine has
[what they need](#verifying-a-change).

## Running the app

Run `silo up` from the repository root so Tilt receives the project's `.env`
if present. Use a second terminal in the same directory to stop it.

```sh
silo up            # one dev under Tilt, on the WEB_PORT silo assigns this worktree
silo down
```

silo writes each worktree's ports to `.localnet.env`. To change the preferred
web or Tilt port, edit `[ports]` in `silo.toml` and restart the stack. Use
`silo down --clean` to release the ports and remove the generated files.

For a native app, stop silo first and run One in `apps/app`. It starts its own
dev server on `WEB_PORT` (8081 when unset), builds the app, opens it, and reloads
it as you edit:

```sh
cd apps/app
bun run ios --device <simulator udid>
bun run android --device <emulator serial>
```

Leave out `--device` to use the running simulator or emulator.

## Verifying a change

`bun run verify` runs every leg; name legs to run only those, for example
`bun run verify static web`.

| Leg       | Proves                                                                     |
| --------- | -------------------------------------------------------------------------- |
| `static`  | `check`, `test`, `knip`, `jscpd`, and `build` pass                         |
| `web`     | under `silo up`, the app tests pass in Chromium                            |
| `ios`     | the built app passes them on a new simulator, answered by the Swift module |
| `android` | the built app passes them on a new emulator, answered by the Kotlin module |

The app tests are `apps/app/tests/*.one.test.ts`. They save screenshots under
`apps/app/.one/captures/`; logs land in `tmp/verify/`. Each native leg removes
the simulator or emulator it created. CI runs `static` through `ci.yml` and the
other legs through `verify.yml`.

One downloads what it needs the first time: a Chromium for the web tests, and
its build support for each native target into `~/.one`.

- `ios` needs an Apple Silicon Mac with Xcode 27.2 or newer and an iOS
  simulator runtime.
- `android` needs JDK 17 or 21, the emulator with a `google_apis` system image,
  and the packages in the command below. Set `ANDROID_HOME` if the SDK is not at
  `~/Library/Android/sdk`, and `VERIFY_ANDROID_IMAGE` to pick a system image.

```sh
sdkmanager "platform-tools" "cmdline-tools;latest" "build-tools;37.0.0" "platforms;android-37.0" "ndk;27.1.12297006"
```

## What One 3 does not do yet

Tried with One 3.28.0. One's own list of what is finished is in
`apps/app/.one/docs/status.md`, which calls Android "developing".

- **React Native and Expo libraries do not work.** The native build refuses an
  app that imports one. One has its own versions of the common device features,
  listed in `apps/app/.one/docs/native/`.
- **A Nitro library may build on Android only.** `react-native-mmkv` 4.3.2, the
  one tried, stores and reads a value on Android. On iOS the build stops at
  `'jsi/jsi.h' file not found`.
- **Headings are not bold on Android,** even with `font-weight: 700`. They are on
  iOS and the web.
- **iOS builds need Xcode 27.2 or newer** on an Apple Silicon Mac.

## Merging typescript-template

This repository shares history with typescript-template. To take its changes:

```sh
git remote add template https://github.com/alleneubank/typescript-template.git
git fetch template
git merge template/main
bun install        # regenerate bun.lock if it conflicts
mise lock          # if mise.toml or mise.lock conflict
```

The files this template changes from typescript-template are `README.md`,
`package.json`, `bunfig.toml`, `mise.toml`, `mise.lock`, `tsconfig.json`,
`.gitignore`, `bun.lock`, `scripts/setup.ts`, and
`.github/workflows/update-deps.yml`; expect conflicts only there.

## Commands

These are Bun's own, with nothing to install:

| Command             | Does                                                   |
| ------------------- | ------------------------------------------------------ |
| `bun install`       | install dependencies from `bun.lock`                   |
| `bun lint`          | lint, with the rules that need types; `--fix` fixes    |
| `bun fmt`           | format in place; `--check` only reports                |
| `bun run typecheck` | `bun check` for the packages, `one check` for the app  |
| `bun run test`      | `bun test`, resolving sibling packages from source     |
| `bun run check`     | typecheck, lint, and format check                      |
| `bun run release`   | build, `bun publish --recursive`, then tag the release |

`bun check` and `bun run check` both run the `check` script. The type checker
alone is `bun run typecheck`.

These come from other tools:

| Command             | Does                                            |
| ------------------- | ----------------------------------------------- |
| `bun run build`     | build every package with tsdown                 |
| `bun run knip`      | find unused files, exports, and dependencies    |
| `bun run jscpd`     | find copied code                                |
| `bun run verify`    | static checks, then the app on each platform    |
| `bun run changeset` | record a release note                           |
| `bun run version`   | turn release notes into versions and changelogs |

Lint and format settings are in `bunfig.toml`.

## Git hooks

Bun does not install Git hooks, so lefthook does. Before a commit it type
checks, and lints and formats the staged files, staging what it fixed. Before a
push it runs `check`, `test`, `knip`, and `jscpd` on the whole tree.

The push hook checks the files in your working tree, not the commits being sent,
so a broken commit can still get through. CI checks the pushed commit, on pull
requests and on `main`.

## Layout

```
apps/app/   the One app: routes in routes/, native modules in native/
apps/       other private applications
packages/   publishable libraries
```

Packages build with tsdown into `dist/`, unbundled, as ESM and CJS with matching
declarations. `bun build --library` writes one module format per build and
bundles each entry point into one file, so it does not replace tsdown here.

`isolatedDeclarations` is on, so exported symbols need explicit type
annotations. That is what lets tsdown generate declarations through oxc rather
than the TypeScript compiler.

## Adding a package

Copy a directory under `packages/`, then:

1. Change `name` in its `package.json`.
2. Keep the `<scope>/source` condition first in its `exports`, pointing at
   `./src/index.ts`. Typechecking resolves sibling packages from source through
   that condition, so `check` works before anything is built. Bun does not read
   `customConditions` from `tsconfig` at runtime, so `test` and `start` pass the
   same condition with `--conditions`.
3. Add it to `references` in the root `tsconfig.json`, and in the `tsconfig.json`
   of any package that imports it.
4. Run `bun install`.

There is no central path map to update.

## Publishing

Record a change with `bun run changeset`, apply the versions with
`bun run version`, commit, then run `bun run release`. It publishes each package
whose version is not on the registry yet, skips private ones, and creates the
Git tags, which you push with `git push --follow-tags`. npm keeps a scoped
package restricted unless its `package.json` has
`"publishConfig": { "access": "public" }`.

To see what a package would contain, build it and run `bun pm pack --dry-run` in
its directory; `bun publish --dry-run` needs an npm login.

## Toolchain

`mise.toml` and `mise.lock` pin Bun along with Tilt, lefthook, jq, ripgrep,
uutils coreutils, silo, janitor, and One, with a checksum for each platform's
download. One is a single binary and has no build for Intel Macs, so neither does
this template. CI installs the same lockfile through `jdx/mise-action`.
Instead of activating mise, you can review `.envrc` and run `direnv allow`; that
also loads the optional `.env`, `.env.local`, and `.envrc.private` files. On
Linux, mise sets
`PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=true`. uutils ships one multicall
binary, so run its utilities as `coreutils <utility>`, for example
`coreutils sort`; plain `sort` stays the system one.

The weekly dependency workflow bumps the mise pins and `mise.lock` except Bun
and uutils coreutils, and runs on macOS so a pin without macOS builds fails
before it lands. It then starts CI on the commit it pushed. Change Bun in
`mise.toml`, `engines.bun`, and `@types/bun` together, then run `mise lock` and
`bun install`. coreutils stays on 0.12.0 because 0.13.0 ships no macOS builds.
