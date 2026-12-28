# ivin

A desktop app to run and supervise coding agents (Claude Code, Codex, ACP agents), built so that your agents can change it: through files and a CLI for anything declarative, and through TypeScript plugins for anything else.

## Status

Work in progress, version 0.x, with Claude Code as its only harness. Betas for macOS on Apple silicon are published on the [Releases](https://github.com/pchmn-labs/ivin/releases) page. The design is in [docs/architecture/](docs/architecture/README.md), and the plugin API may change without notice until 1.0.

## What it is

- **Electron, React and TypeScript**, with a server process written with Effect.
- **Everything is a plugin**, the built-in features included: a plugin is a folder with a `package.json`, and a `server.ts`, a `ui.tsx` or both under `src/`. A user's UI half is compiled on load.
- **Files and a CLI first**: settings, themes and keybindings live in watched files, session annotations in the app's database, and every `ivin` command is something the UI can do too.
- **A broken plugin does not take the app down**: the plugins' server halves run in a process of their own, which restarts without a plugin that blocks or crashes it, and the app starts in safe mode after a crash ([Error isolation](docs/architecture/README.md#error-isolation)).

## Install it

ivin runs on Macs with Apple silicon (M1 and later).

1. On the [Releases](https://github.com/pchmn-labs/ivin/releases) page, download `ivin-<version>-arm64.dmg` from the newest release.
2. Open the DMG and drag `ivin` onto `Applications`.
3. Open ivin from `Applications`. macOS says it cannot verify that ivin is free of malware, because ivin is not signed with an Apple Developer ID: click **Done**.
4. In System Settings → Privacy & Security, scroll to Security, where macOS says ivin was blocked, and click **Open Anyway**.
5. Open ivin again and click **Open**.

macOS asks only the first time. ivin then updates itself: Settings → Updates has the option to get beta versions, on by default when you installed a beta.

## Run it from source

Needs Node 24.11 or later and pnpm (the version is pinned by `packageManager` in `package.json`).

```sh
pnpm install
pnpm dev        # builds the server and the CLI, then starts the UI and the desktop app
pnpm test       # runs the tests; pass paths to run only some
pnpm check      # lint, format and type-check; the CI also runs the tests
pnpm bench <before> <after>   # compares the speed, CPU, memory and size of two versions, on macOS (docs/benchmark.md)
```

To change ivin, start with [CONTRIBUTING.md](CONTRIBUTING.md): most features are plugins. Before writing code, read [AGENTS.md](AGENTS.md) and [docs/conventions/](docs/conventions/README.md).

## Why

ivin replaces a fork of MonoCode in which every feature was shaped by the cost of the next upstream merge. It starts from what that fork taught about the extension points a real feature set needs.

ivin owes much of its design to [T3 Code](https://github.com/pingdotgg/t3code) (server process, Effect stack, provider layer…) and [MonoCode](https://github.com/hardbeat920/monocode) (features, agents running in worktrees…).

## Licence

[MIT](LICENSE). Third-party material is listed in [NOTICE](NOTICE).
