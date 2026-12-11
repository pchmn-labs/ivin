# Plugin dependencies are installed from the plugin's lockfile by the pnpm ivin ships

A plugin lists npm packages in its `package.json` and pins them in a `pnpm-lock.yaml` beside it, written by `ivin plugin lock <id>`. Before compiling the plugin, the server installs them with a pnpm that ships inside the app and runs on the app's own Node, so nothing comes from the user's `PATH`. The install is frozen to the lockfile, runs no install scripts, and is shared by plugins with the same dependencies. The plugin's imports of its dependencies never resolve from its own `node_modules`. A dependency with a native module fails the plugin, since a UI half runs in the window.

pnpm 11 rather than 12: pnpm 12 runs only as a native executable per platform (48 to 65 MB), which would sit outside the asar archive and be signed with the app. pnpm 11 is JavaScript, 24 MB, and installs lockfiles written by pnpm 12. Moving the shipped pnpm to a major that changes the lockfile format needs a check that it still installs lockfiles written by the previous one.

## Considered options

- **Reading the plugin's own `node_modules`**: rejected because what an author or an agent leaves there would change the loaded plugin without changing its lockfile, and native modules built for the author's Node would slip in.
- **Bundling by the author**: rejected because every plugin would carry a build step, and its React would be a copy unless the author knew to mark it external.
- **The user's own `npm` or `pnpm`**: rejected because an app opened from the Dock has no `PATH` to it, many users have neither, and their versions differ.
- **Shipping npm**: rejected because pnpm's store shares files between plugins and its lockfile pins the whole tree.
- **Install scripts**: rejected because they run arbitrary code outside any approval, and a UI half has no use for what they usually build.

## Revisit if

pnpm 11 stops receiving fixes, or ivin is signed and distributed: the executable's size and signing are then the cost of staying current.
