# Contributing to ivin

For anyone who wants to change ivin, and for the agent that writes the change. `AGENTS.md` and the docs it names say how the code is written; this page says where a change goes.

## A feature is a plugin

ivin keeps its core small so that each user can shape their own window without changing everyone else's. A new panel, card, badge, command, agent tool or way to draw a tool call starts as a plugin in `~/.ivin/plugins/`, outside this repository, even when editing the core looks shorter.

1. Read `apps/server/skills/ivin-plugin/SKILL.md` and run `ivin plugin spec --json`, which lists every slot, method and type a plugin can use.
2. Look for the closest built-in plugin in `plugins/`: it uses the same API as yours, and yours can replace it, whole or one contribution at a time.
3. Build the plugin with `ivin plugin new <id>`.
4. To share it, push it to a git repository of your own. Others install it with `ivin plugin install <git-url>`.

The plugin API can break in any 0.x version, so expect to fix a plugin after an update.

## When the plugin API is not enough

Open an issue before writing code in the core. It says what the plugin should do for its user, what you tried with the API, and the one thing that is missing. Suggest the smallest addition that other plugins could use too: a slot, a hook, a placement, an event.

Once the maintainer agrees on the issue, the pull request adds that extension point alone. The feature stays in your plugin.

## What a pull request can change

| Change | Route |
|---|---|
| A bug fix, with a test that fails without it | A pull request |
| A correction to the docs | A pull request |
| An extension point of the plugin API | An agreed issue, then a pull request |
| A built-in plugin: what it shows or does, or a new one | An agreed issue, then a pull request |
| The window's frame, the transcript list, the server, a harness, the look in `DESIGN.md` | An agreed issue, then a pull request |
| A change that goes against an ADR in `docs/adr/` | An issue that names the ADR and says what has changed since |

A preference of yours, such as a colour, a size or a default, belongs in a setting, a theme, a keybinding or a plugin of your own.

## Sending it

- Work on a branch of your fork, one subject per pull request. Several changes made together for your own use are sent one by one.
- Follow `AGENTS.md` and `docs/agents/pr.md`. The maintainer sets the labels and asks for the bots' reviews.
- Run `pnpm check` and `pnpm test:changed` before you open it.
- Read the whole diff yourself first, and be ready to explain each part of it, whoever wrote it.
