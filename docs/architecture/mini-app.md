# Mini-app

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `mini-app` module. The design shared by every module is in [the architecture](README.md). Why the server runs mini-app processes with Electron's Node: [ADR-0033](../adr/0033-the-server-runs-a-mini-apps-process-with-electrons-node-while-a-page-holds-it.md); their trust: [ADR-0019](../adr/0019-a-project-plugin-runs-only-content-the-user-trusted-unless-the-project-has-full-trust.md).

- A mini-app's id is its folder in the project's checkout or in `~/.ivin/apps/`. A run is that mini-app from one folder: the checkout, a worktree's copy asked for by the CLI, or a session's working folder in edit mode.
- A page holds a run through `miniApp.attach`, from its view's `useLive`, which stays mounted while the tab is open, selected or not. The run stops a few seconds after its last holder ends, so a window reload does not restart it. A run started by `miniApp.start`, edit mode or `display: background` lasts until it is stopped.
- A project's mini-apps are listed and run only in a trusted project folder ([ADR-0010](../adr/0010-ivin-asks-the-user-to-trust-a-project-folder-before-running-git-or-an-agent-in-it.md)), as git is.
- Trust compares the hash of the folder the run comes from, so a worktree's copy with the same content runs without a question.
- The content hash covers the files git lists for the mini-app (tracked, and untracked but not ignored), less its `node_modules/` and `dist/`, so an install, a build or a tool's cache never asks for trust again; trust therefore does not cover what is written there.
- An edit-mode run from the project's checkout adopts each new hash as trusted while its `permissions` stay the same, so the agent's changes never ask.
- A stop ends the process but not `miniApp.attach`: an open tab follows the run and shows Start; it is held again only when a page subscribes.
- `pnpm install` runs before a start only when `pnpm-lock.yaml` changed since the last install, which a marker file in `node_modules/` records.
- Each run's output is kept in a bounded buffer; a reader gets a `reset` when lines were dropped, as a terminal does.
- Every process runs in its own process group, killed with the run, so a command's children stop with it; the server also kills them when it exits.
- A mini-app's window of its own is held from the main window, like a page: the desktop app keeps the list of open windows, and the main window holds the run of each one, so a reload of the main window holds them again. Until the run answers, the desktop app shows a page of its own in the window, with the state the main window sends it.
- The desktop app keeps each mini-app window's last bounds in `~/.ivin/mini-app-windows.json`, by the mini-app's id, and opens it again on a screen that is still there.
