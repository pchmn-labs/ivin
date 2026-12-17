# A project plugin runs only content the user trusted, unless the project has full trust

A project's plugins sit in the agent's working folder, so an agent's file write, or a `git pull`, could become code that runs in ivin outside the harness's approvals. So a project plugin runs only a version whose content hash the user trusted. After a change, the trusted version keeps running and the user is asked again with the change shown. Trusting the project folder ([ADR-0010](0010-ivin-asks-the-user-to-trust-a-project-folder-before-running-git-or-an-agent-in-it.md)) does not trust its plugins.

A project's mini-apps follow the same rule: one runs only content whose hash the user trusted, and the question lists its declared permissions and says its process reads files and the network without them. Starting a mini-app in edit mode from a session's working folder trusts that folder's content for the run, so the agent's changes show without a question; a change to its `permissions` stops the run.

A project can instead have **full trust**, set by the user, for its plugins and its mini-apps: a change runs at once and is listed with its diff, without blocking. Full trust never covers a change to the declared `permissions` ([ADR-0011](0011-a-plugin-declares-the-harness-exec-and-fetch-calls-it-makes.md)), and safe mode ignores it.

## Considered options

- **Asking again at every change, with no way out**: rejected because a plugin the team edits often would ask all day, and users would approve without reading.
- **Trusting the repository once**: rejected because a `git pull` would run new code with no question; full trust is that choice, made on purpose.
- **Trusting what is committed and asking only for the working tree**: rejected because a pull is what brings the code.

## Revisit if

Users keep full trust on for every project, which would make the question not worth asking.
