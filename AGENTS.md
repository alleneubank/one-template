# one-template

A One 3.28 app (`apps/app`) for web, iOS, and Android in a Bun monorepo derived
from typescript-template. README.md covers setup and every script; this file
covers what an agent needs to run, try, and prove a change.

## Toolchain

- `mise install --locked` installs every pinned tool, including One, silo,
  janitor, and Tilt. Run commands through mise (activated shell,
  `mise exec --`, or direnv).
- silo needs a running Docker engine (OrbStack on macOS) even though this
  project does not use k3d.
- One 3 is not One 2, Vite, Metro, or React Native. After `bun run check`, its
  documentation for the pinned version is in `apps/app/.one/docs/`; look an API
  up there before using it. Write HTML and CSS, not React Native components.

## Run and try the app

- Web: `silo up` from the repository root starts `one dev` under Tilt on the
  `WEB_PORT` silo assigned to this worktree (read it from `.localnet.env`).
  From `apps/app`, `one capture <path> --url http://localhost:$WEB_PORT` saves a
  screenshot of a route. Stop with `silo down`, then `silo down --clean`.
- iOS: create a simulator
  (`xcrun simctl create <name> <device type> <runtime>`), then from `apps/app`
  run `WEB_PORT=<free port> bun run ios --device <udid>`. Delete the simulator
  by UDID when done.
- Android: start an emulator you created (`ANDROID_AVD_HOME` inside this
  worktree's `tmp/`), then from `apps/app` run
  `WEB_PORT=<free port> bun run android --device <serial>`. Kill the emulator by
  serial and delete its AVD when done.
- `one test --target web|ios|android` drives the app; see
  `apps/app/tests/app.one.test.ts` and `.one/docs/testing.md`.
- The app id and name live in `apps/app/app.identity.ts`.
- Native modules: Swift in `apps/app/native/AppNative/` (a Swift package),
  Kotlin in `apps/app/native/*.kt`. One generates the `*.d.swift.ts`,
  `*.d.kt.ts`, and `.one-native-source.*` files; commit them, do not edit them.
  `apps/app/features/native/device*.ts` picks the platform's module.

## What proves a change

`bun run verify [static] [web] [ios] [android]` (all legs when none are named).
Screenshots go to `apps/app/.one/captures/`, logs to `tmp/verify/`.

- `static`: check, test, knip, jscpd, and build. Enough for a change with no
  runtime effect (docs, types, tooling config).
- `web`: required for any change under `apps/app` or to `silo.toml`,
  `Tiltfile`, or the dev server.
- `ios` and `android`: required for changes to native modules,
  `one.config.ts`, `app.identity.ts`, or anything that renders on device. Each
  creates and removes its own simulator or emulator.

CI runs `static` in `ci.yml` and the app legs in `verify.yml`.

## Merging typescript-template

This repository shares history with typescript-template; merge it, do not
rebase or copy files:

```sh
git remote add template https://github.com/alleneubank/typescript-template.git  # once
git fetch template
git merge template/main
```

Resolve `bun.lock` conflicts with `bun install` and `mise.lock` conflicts with
`mise lock`. Conflicts elsewhere are limited to the files this template changed:
`README.md`, `package.json`, `bunfig.toml`, `mise.toml`, `tsconfig.json`,
`.gitignore`, and `scripts/setup.ts`. Run `bun run verify`
after the merge.
