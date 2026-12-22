# A plugin is on in every project or in the projects the user picks, and a project plugin in the projects that ship it

Some plugins make sense only in some repositories, so the user can keep a built-in or user plugin to the projects they pick, by path, instead of each plugin keeping its own list of folders. A project plugin is on only in the open projects that hold its folder, and the user picks no project for it: trusting its content ([ADR-0019](0019-a-project-plugin-runs-only-content-the-user-trusted-unless-the-project-has-full-trust.md)) is trusting it for the project that ships it. In a project where a plugin is off, it adds nothing the user sees or the agent calls: no contribution, command, keybinding or view in the window, and no agent tool in that project's sessions. Its server half is one process shared by every project, so it keeps running while the plugin is on in at least one project, and what it does on its own is not filtered.

## Considered options

- **Stopping the server half in a project where the plugin is off**: rejected because the server half runs once for all projects.
- **An "every project except these" list**: left out, as the picked list covers the cases asked for.
- **A picker for project plugins**: rejected, as above; such a plugin can still be turned off everywhere.

## Consequences

- A pick lists projects ivin knew when it was made: a project opened later is not in it.
