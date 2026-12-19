# A mini-app's channel offers what a plugin's server half reaches through `ctx`, sending a message to a session included

A mini-app and a plugin's server half are trusted the same way ([ADR-0019](0019-a-project-plugin-runs-only-content-the-user-trusted-unless-the-project-has-full-trust.md)) and both run Node code that reads files and the network without asking, so a narrower channel for mini-apps protected nothing and pushed authors to write a plugin only to relay what the mini-app could not ask. The channel therefore offers each call of a plugin's server `ctx` that reaches ivin's own state: sessions, tabs, transcript events, annotations, approvals and commands, each group behind its own entry in `app.json`'s `permissions`, which lists calls by group as a plugin's manifest does ([ADR-0011](0011-a-plugin-declares-the-harness-exec-and-fetch-calls-it-makes.md)). Both a mini-app and a plugin can send a message to a session and create one: the user consents when they accept the permission at trust, as for any other call. A plugin's grant reaches every project, a project plugin's too, as its other `ctx` calls do; a mini-app's stays in the project its run acts in.

A user mini-app runs once per project whose tab holds it, and its calls and events cover that project only; a `background` one has no tab and covers every open project. A hook, an event or an agent tool works only while the mini-app runs, so one that must always answer belongs in a `background` mini-app.

## Considered options

- **Keeping every text from a mini-app behind the user's Send**: we did this, and dropped it, because a mini-app could not hand its output to an agent without the user copying it, while a plugin with the same trust already could.
- **`exec`, `fetch` and `harness` on the channel**: left out because the mini-app's process runs programs and reaches hosts itself, and a spawn hook that lives only while a page is open would make agents start differently depending on it.
- **One user mini-app run listing the projects of every tab that holds it**: rejected because a call would still need a project to act in.
