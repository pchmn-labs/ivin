# A plugin's server half puts its acts in usecases/

A plugin had two places for its server half: `rules/` for what a test calls with nothing, and `activate` for everything that calls `ctx`. Every act that runs `gh` or reads an annotation stayed inside `activate`, and the github plugin's grew to about 900 lines.

Now a plugin's server half has `usecases/`: one act per file, a function that takes the plugin's state, which holds `ctx`, and its inputs, so a test runs it with a fake `ctx` without activating the plugin. The state is one object `activate` creates, never module-level variables, so two activations share nothing. A small plugin keeps its acts in `activate`.

## Considered options

- **Moving more code into `rules/`**: rejected because what stays in `activate` calls `ctx`, so it is not pure.
- **A use case that takes only the part of `ctx` it needs**: rejected because the use cases call each other and share caches, so each would thread a different slice of `ctx` through the others.
- **The same layer for the UI half**: rejected because its `hooks/` already hold what calls `ctx` from a component.
