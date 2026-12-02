# A session links its issues and pull requests as subjects or related items

A session's `pr` and `issue` annotations take an optional `role`: `subject` (the work of the session) or `related` (something it only mentions). The `relation` says what the session did with the item (`created`, `referenced`, `reviewed`, `resolved`, `branch`); the role says whether the item is the session's work. One field could not hold both: the issue named in the first message and an issue the agent cites along the way both got `relation: referenced`, and the tab could not tell them apart.

A missing role is deduced from the relation: `referenced` gives `related`, every other relation gives `subject`, so annotations stored before the role existed keep working. `roleOf` in `@ivin/plugin-api` is the one place that says so, and the CLI, the server and the plugins all use it. When several annotations of the same URL disagree, `subject` wins.

The `github` plugin writes the issue or pull request named in the session's first message with `relation: referenced` and `role: subject`. `ivin link` takes `--role subject|related`, deduced from `--as` when left out. The `work-items` plugin (it was `prs`) shows the subjects on the session's tab and first in its card, and the related items in a "Related" section of the card.

## Considered options

- **A new relation for the first message's item**: rejected because the relation says what the session did with the item, and the role whether it is the session's work. Mixing both was the cause of the ambiguity.
- **Linking an issue whenever the agent runs `gh issue view`**: rejected because reading an issue does not make it the session's work.
- **Changing a row's role by hand from the card**: left for later.

## Revisit if

Users need to move an item between subjects and related from the card, or a third role appears.
