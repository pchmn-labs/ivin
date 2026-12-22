# A plugin declares the harness, exec and fetch calls it makes, and ivin refuses the others

A plugin can change how agents are spawned, run a program, reach a host and send a message to a session or create one through its `ctx`. Nothing told the user what a project plugin does when they trust it, and nothing stopped a plugin from calling what it never meant to. So a plugin lists in its manifest's `permissions` the hooks, programs, hosts, session calls and protected methods it uses, and its `ctx` refuses every other call:

```json
"permissions": {
  "harness": ["beforeSpawn"],
  "exec": ["gh", "git"],
  "fetch": ["api.github.com"],
  "sessions": ["send", "create"],
  "methods": ["github.query"]
}
```

The check sits where the call crosses into the server or the plugin host. The permissions limit `ctx` only: a server half is Node code and can reach the file system and the network without it, and the server halves in one worker of the plugin host can change each other. Every UI half runs in the window's page, so it can reach what the window reaches, the requests of other plugins included. ivin says so in the trust prompt, and never words a permission as a limit on the plugin's code. `ctx.methods.call` calls another plugin's method, which runs with that plugin's permissions, and needs no permission unless the method is protected.

A plugin protects a method when the user should see who calls it. Its manifest names the method and says what it does:

```json
"protectedMethods": { "query": "Read GitHub with the project's account" }
```

ivin refuses a protected method, with the code `not_permitted`, to a plugin or a mini-app that does not list its full id under `methods`. The window, `ivin run` and the agent have no manifest to list it in, so they are always refused. A plugin can call its own. A mini-app can pass a protected method only a `projectPath` its run acts in ([ADR-0036](0036-a-mini-apps-channel-offers-what-a-plugins-server-half-reaches-and-can-send-a-message-to-a-session.md)). The trust prompt shows each listed method with its description, or its id alone when the plugin that protects it is missing. The descriptions are in the manifest, not only in the code, so that the prompt can show them before the plugin runs. A plugin can offer a protected method again through one of its own that anyone can call: ivin accepts this, since the permission informs the user and does not limit the plugin's code.

## Considered options

- **Asking the user at the first call of a protected method**: rejected because permissions are given in the trust prompt.
- **`fs` and server-side `net` permissions**: rejected because a server half reaches both without `ctx`, so a permission would promise a limit nothing enforces.
- **A process per plugin under Node's permission model**: rejected because it multiplies processes and memory for a limit that still leaves `child_process` behind a flag.
- **Naming the permission `net`**: rejected because it reads as raw sockets; it covers `ctx.fetch` and hosts only.
- **Refusing `node:` imports at compile time**: rejected because a dependency can reach the same modules, and a dynamic import evades a check on names.
