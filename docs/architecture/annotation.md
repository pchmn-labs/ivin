# Annotation

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `annotation` module. The design shared by every module is in [the architecture](README.md).

- Annotations are stored on a session or a project. The kinds defined in `contracts` (`annotationKinds`) have their `data` checked against their shape and name the field that is their key: writing the same `ns`, `kind` and key on the same target again updates that annotation. Any other kind has no key, so each write adds one.
- `pr` and `issue` are keyed on their `url`, which must be in the form `forgeUrlOf` returns. `ivin link` takes `created`, `referenced` and `reviewed` for a pull request, and `created`, `referenced` and `resolved` for an issue; `branch` (the pull request of the session's branch) is the forge plugin's. `role` is `subject` or `related`; a missing role is `related` for `referenced` and `subject` for any other relation (`roleOf` in `@ivin/plugin-api`), and when annotations of one URL disagree `subject` wins ([ADR-0024](../adr/0024-a-session-links-its-issues-and-pull-requests-as-subjects-or-related-items.md)). The fields beyond `url`, `relation` and `role` are for the forge's plugin to fill.
- `citation` (`kind`, `issue` or `pr`, and a positive `number`, no repository) is keyed on its `number` and written by the server from a session's first message; the forge's plugin turns it into a link ([session](session.md)).
- Plugins write annotations in their own namespace and cannot write another's; `ctx.annotations.listAll` reads every namespace, read only.
