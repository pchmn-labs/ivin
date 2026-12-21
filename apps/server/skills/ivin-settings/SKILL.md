---
name: ivin-settings
description: Use the `ivin` command to read or change the settings of ivin, the app this session runs in, to attach a fact to this session, and to find why ivin misbehaves. Use when the user asks to read or change an ivin setting, when you want to attach a fact to this session other than a pull request or an issue, or when an `ivin` command or tool fails.
---

# The `ivin` command

ivin is the app that started this session. The `ivin` command on your `PATH` talks to it. Each command applies to your own session (`$IVIN_SESSION_ID`) unless you pass `--session <id>`; outside an ivin session, `--session` is required.

Every command takes `--help`, and `--json` to print `{ "ok": true, … }` or `{ "ok": false, "error": { "reason", "message" } }`. Exit codes: 0 ok, 1 failed, 2 invalid usage, 3 ivin is not running. Read the message of a failed command: it says what to fix.

To link a pull request or an issue to this session, or to retitle it, call the `link` and `rename_session` tools of ivin's MCP server. An agent without that server, such as one started in a terminal tab, runs `ivin link <url> --as <relation>` and `ivin session rename "<title>"` instead.

## Read or change ivin's settings

```sh
ivin settings get                       # every setting in use, one `path = value` line each
ivin settings get tabs.stopAgentOnClose # one setting
ivin settings set tabs.stopAgentOnClose false
```

The settings live in `~/.ivin/settings.json`, a JSON file with comments. Change them with `ivin settings set` rather than by editing the file: it checks the path and the value's type, keeps the file's comments, and ivin applies the change at once. The value is read as JSON, else as a string. An unknown path lists the known ones.

## Attach another fact to this session

```sh
ivin session annotate --kind <kind> --data '<json>' [--ns <ns>]
```

An annotation is a typed piece of data on the session, which ivin and its plugins read. `--kind` names what it is (`note`, for instance), `--data` holds it as JSON, and `--ns` defaults to `cli`. Use the `link` tool for pull requests and issues: it checks the URL for you.

## When something fails

Run `ivin doctor`: one line per check (the app, its socket, the settings and keybindings files, this skill, the agent's program), exit 1 when one fails. Exit code 3 means ivin is not running, or that this session's ivin serves no socket: ask the user to open ivin.
