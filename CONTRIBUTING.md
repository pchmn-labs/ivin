# Contributing to ivin

For anyone who wants to change ivin, and for the agent that writes the change. `AGENTS.md` and the docs it names say how the code is written; this page says where a change goes.

## A feature is a plugin

ivin keeps its core small so that each user can shape their own window without changing everyone else's. A new panel, card, badge, command, agent tool or way to draw a tool call starts as a plugin in `~/.ivin/plugins/`, outside this repository, even when editing the core looks shorter.

1. Read `apps/server/skills/ivin-plugin/SKILL.md` and run `ivin plugin spec --json`, which lists every slot, method and type a plugin can use.
2. Look for the closest built-in plugin in `plugins/`: it uses the same API as yours, and yours can replace it, whole or one contribution at a time.
3. Build the plugin with `ivin plugin new <id>`.
4. To share it, push it to a git repository of your own. Others install it with `ivin plugin install <git-url>`.

The plugin API can break in any 0.x version, so expect to fix a plugin after an update.

## Changing the plugin API is the last resort

Build the plugin with the API as it is, even when the result differs a little from what you had in mind: use another slot, a view, a method of your server half, or replace a built-in contribution. An addition that would make the plugin simpler or nicer is not needed.

An addition is needed when the plugin cannot do its job at all without it. Then send a pull request that adds only that, in a form other plugins can use, and keep the feature in your plugin. Its description says what the plugin does for its user, and what you tried with the current API and why each attempt fails. Without those attempts, it is closed.

## What a pull request can change

A pull request fixes a bug, with a test that fails without the fix, or corrects the docs. As a last resort, it adds to the plugin API.

The rest of this repository is the maintainer's to change: the built-in plugins, the window, the server, the harnesses and the design. Together they are one person's view of what ivin is. To make a built-in plugin look or work another way, replace it with a plugin of your own; for a colour, a size or a default, use a setting, a theme or a keybinding.

## Sending it

- Work on a branch of your fork, one subject per pull request.
- Follow `AGENTS.md` and `docs/agents/pr.md`. The maintainer sets the labels and asks for the bots' reviews.
- Run `pnpm check` and `pnpm test:changed` before you open it.
- Read the whole diff yourself first, and be ready to explain each part of it, whoever wrote it.
