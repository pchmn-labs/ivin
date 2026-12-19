# The server runs a mini-app's process with Electron's Node, while a page holds it

A mini-app's process is started by the server, not by a plugin's server half: the plugin host's worker for a group goes down when one of its plugins crashes or reloads, and that must not stop mini-apps. The server runs the manifest's command in the folder the mini-app runs from, with Electron's own Node (`ELECTRON_RUN_AS_NODE=1`) and the pnpm ivin ships ([ADR-0008](0008-plugin-dependencies-are-installed-by-the-pnpm-ivin-ships.md)) first on its `PATH`, so a mini-app runs on a machine with no Node installed. It gives the process a port in `PORT`, the one the run had last time while it is free, so that its page keeps its origin, and the mini-app is ready when that port accepts a connection.

A `page` or `window` mini-app runs while a page holds it and stops a moment after the last one closes; a `background` one starts with ivin; every one stops when ivin quits. A process that exits is restarted a few times, then shown as failed with its output. A run is the mini-app and the folder it runs from, so two worktrees run two copies on two ports.

Native Node modules are not supported: they are built for Node's ABI, not Electron's. A mini-app that needs a database uses `node:sqlite`.

## Considered options

- **The mini-app's process in a plugin's server half**: rejected because a crash or a reload of another plugin of the group would stop it.
- **A fixed port in the manifest**: rejected because two folders of one project would collide.
- **Vite's dev server for every run**: rejected because it costs far more memory than one Node process; it runs in edit mode only.
- **The user's own Node**: rejected because a user may have none, or one of another major version.

## Revisit if

Mini-apps need native modules often enough that rebuilding them for Electron's ABI is worth the install time.
