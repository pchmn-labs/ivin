# A plugin offers methods, whose arguments ivin checks and whose failures carry a code

A plugin's server half registers a method with `ctx.methods.register(name, options, handler)`, and another plugin, the window, a mini-app, `ivin run` or an agent calls it. ivin adds the plugin's id to the name (`reference` becomes `github.reference`) and refuses a name with a dot. The server and the plugin's worker both check it, so a plugin cannot register a method under the id of a plugin that runs in another worker, as the built-in ones do. The user plugins that share a worker can still change each other ([ADR-0011](0011-a-plugin-declares-the-harness-exec-and-fetch-calls-it-makes.md)). A caller always gives the full id.

`options.args` is the JSON Schema of the arguments. ivin checks each call against it before the handler runs, whoever calls, so a handler does not check them by hand. The check runs in the plugin's worker: a schema that is slow to check holds that worker, not the server. `agentTool: true` offers the method to the agent; a schema alone does not.

The interface `PluginMethods` types each method's arguments and result, and a plugin can augment it, as it does `SlotProps` ([ADR-0038](0038-a-plugin-declares-slots-named-after-its-id-that-other-plugins-add-to.md)). The types of the built-in plugins' methods ship with the plugin API.

A call that fails gives a code: `not_found`, `invalid_args`, `not_permitted`, `timed_out` or `failed`, which are ivin's, or one of the method's own, with JSON details. A handler that throws one of ivin's codes fails with `failed`, so `not_found` always means that no running plugin has the method. The handler learns who called it.

Plugins still declare no dependency on each other. A declared dependency would need an order to load the plugins in, a reload of every plugin that depends on the one reloaded, and an API version for each plugin. A caller handles `not_found` instead.

What a mini-app declares in `app.json` stays a command, because the palette lists it and the user can run it. `methods.call` and `ivin run` still reach it, and ivin does not check its arguments.

## Considered options

- **A schema library in the plugin API**: rejected because agent tools and mini-app commands already describe their arguments in JSON Schema, which needs no library in the plugin.
- **Checking the result**: rejected because it would check the called plugin against its own schema, not against what the caller expects.
- **A permission to call any method**: left out; a method runs with its own plugin's permissions, and only one its plugin protects needs a permission ([ADR-0011](0011-a-plugin-declares-the-harness-exec-and-fetch-calls-it-makes.md)).
- **Keeping `ctx.commands` as an alias**: rejected because the API would have two ways to do one thing once it is frozen.
