# A session links its issues and pull requests as subjects or related items

A session's `pr` and `issue` annotations take a `role`, `subject` (the session's work) or `related` (something it only mentions), beside their `relation`, which says what the session did with the item. One field could not hold both: the issue named in the first message and one the agent cites along the way were both `referenced`, and the tab could not tell them apart.

A missing role is deduced from the relation, so annotations stored before the role existed keep working, and one function in the plugin API says how, for the CLI, the server and the plugins. When annotations of one item disagree, `subject` wins.

## Considered options

- **A new relation for the first message's item**: rejected because it mixes what the session did with whether the item is its work, which caused the ambiguity.
- **Linking an issue whenever the agent reads it**: rejected because reading an issue does not make it the session's work.

## Revisit if

Users need to move an item between subjects and related items by hand, or a third role appears.
