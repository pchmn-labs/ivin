# Plugins and mini-apps listen to ivin's events through one function, `events.on`

A plugin's server half and a mini-app listen to a plugin event with `events.on(name, handler)`, which returns a function that stops the handler. Each handler receives one object, and both APIs give an event the same name and the same object. The interface `PluginEvents` types the names and their objects, and a plugin can augment it, as it does `SlotProps` ([ADR-0038](0038-a-plugin-declares-slots-named-after-its-id-that-other-plugins-add-to.md)). `transcript.event` takes a filter on the type of the transcript's event, which ivin applies before it sends anything, because a session writes many events and most plugins want one or two types. `annotation.changed` and `annotation.removed` take one on the annotation's kind, for the same reason.

The part of a name before its dot says who the event comes from, so a plugin's id may not be `session`, `tab`, `transcript`, `setting` or `annotation`, which are ivin's own.

An event can be missed, when the plugin is off or when too many events wait. A plugin that needs the exact state reads it when it starts.

`harness.beforeSpawn` stays a hook: ivin waits for its answer, and an event has none.

## Considered options

- **One annotation event with a `removed` flag**: rejected because every handler would have to test it.
- **One hook per event** (`sessions.onCreated`, `tabs.onClosed`…): we did this, and dropped it, because each new event added a member to two APIs, and a plugin's hooks could not be stopped.
- **Keeping the hooks beside `events.on`**: rejected because the API would have two ways to do one thing once it is frozen.
- **Positional arguments per event**: rejected because adding a field would break the handlers.
- **Events that plugins emit**: left out because no plugin needs them yet; `PluginEvents` and the reserved names leave room for them.
