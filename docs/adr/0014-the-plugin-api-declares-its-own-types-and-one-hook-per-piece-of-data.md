# The plugin API declares its own types and one hook per piece of data

`@ivin/plugin-api` declares every type a hook, a slot prop or a `UiContext` member exposes, and re-exports nothing from `@ivin/contracts`. The host hands plugins the contracts' objects, and a type test fails when a contract type and its API type stop matching.

A piece of data has one hook, with a parameter for its variants (`useChanges(sessionId, kind)`), never a hook per variant. A hook that selects one item from a larger feed returns that item and re-renders only when it changes.

## Why

- The API is frozen at 1.0.0 once more harnesses are added. Types re-exported from the contracts would freeze the server's contracts with it.
- Other harnesses will change the transcript, so plugins must read items through types the host converts to, not through the server's.
- One hook per variant doubled the API for every feature with two modes, and a plugin that needs one item of the transcript should not re-render for every message.

## Considered options

- **Hooks reserved for built-in plugins**: rejected because it contradicts [ADR-0009](0009-the-window-frame-stays-in-the-app-and-its-features-are-plugins.md), and a user plugin could no longer replace a built-in one.
- **Merging the composer's hooks** (send, send now, interrupt): rejected because they are different acts, not variants of one piece of data.
