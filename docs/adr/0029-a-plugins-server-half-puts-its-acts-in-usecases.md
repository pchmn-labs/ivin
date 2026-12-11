# A plugin's server half puts its acts in usecases/

ADR-0001 splits a package's code by what a test of it needs, and a plugin had only two places for its server half: `rules/` for what a test calls with nothing, and `activate` in `server.ts` for everything that calls `ctx`. Every act that runs `gh`, reads an annotation or schedules a poll therefore stayed inside `activate`, and the github plugin's grew to about 900 lines.

A plugin's server half now has `usecases/`: one act per file, a function that takes the plugin's state, which holds `ctx`, and its inputs. A test runs it with a fake `ctx`, without activating the plugin. `activate` creates the state, registers the commands, polls and listeners, and calls the use cases. The state is one object created by `activate`, never module-level variables, so two activations share nothing. A use case imports only `rules/`, other use cases and `@ivin/plugin-api`; the linter enforces it.

## Considered options

- **Moving more code into `rules/`**: rejected because what stays in `activate` calls `ctx`, so it is not pure.
- **A use case that takes only the part of `ServerContext` it needs**: rejected because the use cases call each other and share caches, so each would thread a different slice of `ctx` through the others.
- **The same layer for the UI half**: rejected because its `hooks/` already hold what calls `ctx` from a component.

## Consequences

- A plugin moves its acts into `usecases/` when its `server.ts` grows; a small one keeps them in `activate`.
- A plugin's tests may still go through `activate`, which tests the wiring and the use cases together.
