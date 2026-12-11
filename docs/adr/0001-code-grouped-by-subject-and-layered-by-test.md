# Code is grouped by domain subject first, and what a test needs decides its layer

A package with logic puts its code in one folder per subject of the domain model, and splits each subject into layers by what a test of a file needs: nothing, test Layers or a fake client, a mounted component, a renderer, or the real outside. Everything about a subject is read in one folder, by a person or an agent, and the code that holds the decisions is tested without a mock, because a file that would need one is split until it does not.

The linter enforces only the edges that keep that true: pure code imports nothing impure, and orchestration imports no adapter, so its I/O goes through something a test can replace. Every other direction is left to the convention, because a rule the linter cannot check is cheaper to state than to fake. `effect/Schema` is the one Effect module pure code imports: a decode is synchronous and needs no Layer, and a test of the harness reads recorded provider lines through it.

A subject keeps one name in every package that handles it, so a search for it finds every piece.

## Considered options

- **Layers first, each with a folder per subject**: rejected because reading one subject means opening every layer.
- **UI atoms in `hooks/` or `adapters/`**: rejected because an atom fed by an RPC stream needs neither a mounted component nor the real server; it runs with a fake RPC client, the test of an orchestration layer, so it gets its own, `atoms/`.
- **Barrel files**: rejected because an import that names its file shows where the code is and avoids import cycles.
