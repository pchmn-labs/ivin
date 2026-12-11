# Annotation

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `annotation` module. The design shared by every module is in [the architecture](README.md).

- A kind defined in `contracts` has a key, so writing it again on the same target updates it; any other kind has none, so each write adds one.
- `pr` and `issue` are keyed on their `url` in the form `forgeUrlOf` returns, so two writers never store one item twice. When annotations of one URL disagree on the role, `subject` wins ([ADR-0024](../adr/0024-a-session-links-its-issues-and-pull-requests-as-subjects-or-related-items.md)).
- The core knows no forge: it writes a `citation` with a number and no repository, and the forge's plugin turns it into a link.
- A plugin writes only in its own namespace and reads every one.
