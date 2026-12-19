# An external plugin runs only content the user trusted in the app

A plugin installed from a recorded source, such as a git repository, brings code the user did not write, and an update brings more. So an external plugin follows the project-plugin trust rule ([ADR-0019](0019-a-project-plugin-runs-only-content-the-user-trusted-unless-the-project-has-full-trust.md)): it runs only a version whose content hash the user trusted, and after an update the trusted version keeps running until the user trusts the new one. It has no full trust. The user gives that trust only in the app, never from the CLI, because an agent can run `ivin` commands. External plugins live in a folder of their own, beside the user's plugins folder, so a plugin the user writes or links keeps running without a question.

## Considered options

- **Asking for trust for every user plugin**: rejected because a plugin the user writes would ask at each save.
- **Cloning into the user's plugins folder, or linking into it**: rejected because ivin could no longer tell a plugin the user wrote from one it installed.
- **Trusting from the CLI (`--yes`, `ivin plugin trust`)**: rejected because an agent could then trust a plugin on its own.
