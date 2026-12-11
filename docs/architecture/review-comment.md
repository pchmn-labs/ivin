# Review comment

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `review-comment` module. The design shared by every module is in [the architecture](README.md).

- A review comment is not an annotation: an annotation is keyed metadata a plugin, the CLI or the agent writes, a review comment is the user's draft with its own shape and lifetime.
- A comment is anchored on the lines it quotes, never only on a line number, so it follows its lines when others are added above them. One that no longer matches is outdated, never deleted.
- Anchoring runs in the window on the diff it holds, so the outdated count covers only the group on screen.
- "Send review" sends every comment as one message through `session.sendMessage`, queued like any other. Comments are cleared only once the send went through.
