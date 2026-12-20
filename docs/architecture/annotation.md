# Annotation

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `annotation` module. The design shared by every module is in [the architecture](README.md).

- A kind defined in `contracts` has a key, so writing it again on the same target updates it; any other kind has none, so each write adds one.
- `pr` and `issue` are keyed on their `url` in the form `forgeUrlOf` returns, so one writer never stores an item twice; rows of one URL from two writers (namespaces) are grouped by URL where they are read. When annotations of one URL disagree on the role, `subject` wins ([ADR-0024](../adr/0024-a-session-links-its-issues-and-pull-requests-as-subjects-or-related-items.md)).
- A pull request or merge request the harness reports created is stored by the core in the `ivin` namespace as `created` and `subject`, whichever plugins run.
- The core knows no forge: it writes a `citation` with a number and no repository, and the forge's plugin turns it into a link.
- A plugin writes only in its own namespace and reads every one.
