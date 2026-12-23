---
name: ivin-settings
description: Use the `ivin` command to read or change the settings of ivin, the app this session runs in, to attach a fact to this session, to read what ivin kept of a past session, and to find why ivin misbehaves. Use when the user asks to read or change an ivin setting, when you want to attach a fact to this session other than a pull request or an issue, when the user asks about a past ivin session or what its transcript showed, or when an `ivin` command or tool fails.
---

# The `ivin` command

ivin is the app that started this session. The `ivin` command on your `PATH` talks to it. Each command applies to your own session (`$IVIN_SESSION_ID`) unless you pass `--session <id>`; outside an ivin session, `--session` is required.

Every command takes `--help`, and `--json` to print `{ "ok": true, … }` or `{ "ok": false, "error": { "reason", "message" } }`. Exit codes: 0 ok, 1 failed, 2 invalid usage, 3 ivin is not running. Read the message of a failed command: it says what to fix.

To link a pull request or an issue to this session, or to retitle it, call the `link` and `rename_session` tools of ivin's MCP server. An agent without that server, such as one started in a terminal tab, runs `ivin link <url> --as <relation>` and `ivin session rename "<title>"` instead.

To work with the other sessions of this project, call `list_sessions`, `read_session` and `send_to_session`; without the MCP server, run `ivin session list`, `ivin session read <id>` and `ivin session send <id> "<text>"`. A message you send may wait for the user to allow it, and the other agent answers only by sending one back.

To hand work to a new session on any installed agent and model, call `list_harnesses` then `create_session`; without the MCP server, run `ivin session harnesses` and `ivin session create "<text>"` with the options its `--help` lists. The user may have to allow it, and the child messages this session when it is done or blocked.

## Read or change ivin's settings

```sh
ivin settings get                       # every setting in use, one `path = value` line each
ivin settings get tabs.stopAgentOnClose # one setting
ivin settings set tabs.stopAgentOnClose false
```

The settings live in `~/.ivin/settings.json`, a JSON file with comments. Change them with `ivin settings set` rather than by editing the file: it checks the path and the value's type, keeps the file's comments, and ivin applies the change at once. The value is read as JSON, else as a string. An unknown path lists the known ones.

`claude.env`, `opencode.env` and `agy.env` hold the environment variables ivin adds to every process of that agent:

```sh
ivin settings get claude.env
ivin settings set claude.env '{"CLAUDE_CODE_ENABLE_TODO_TOOLS":"1"}'
```

`set` replaces all of the agent's variables, so read them first and write them back with your change. An agent gets them the next time it starts; a running one, you included, keeps the values it started with. `PATH` and names starting with `IVIN_` are refused, because ivin sets them. The values are plain text any agent can read: do not put a secret there, and tell the user so if they ask you to.

## Attach another fact to this session

```sh
ivin session annotate --kind <kind> --data '<json>' [--ns <ns>]
```

An annotation is a typed piece of data on the session, which ivin and its plugins read. `--kind` names what it is (`note`, for instance), `--data` holds it as JSON, and `--ns` defaults to `cli`. Use the `link` tool for pull requests and issues: it checks the URL for you.

## Read a past session

```sh
ivin session inspect <session id>                           # harness, run options, folders, status, files
ivin session inspect <session id> --events --type tool_call # its events of one type, one JSON object per line
ivin session inspect <session id> --items                   # what its transcript shows
```

`Recording` is a file of each message the harness exchanged with the agent, one JSON line each, before ivin decoded it. When the transcript lacks something the agent did, compare the recording with the events: a message in the recording with no event is one the decoder dropped. A recording has the format of the harness's test fixtures but is not redacted: it holds paths, commands and images as the agent sent them. `Provider files` are the agent's own files for the conversation. A session that ran before recordings existed, or in a terminal, has none.

## When something fails

Run `ivin doctor`: one line per check (the app, its socket, the settings and keybindings files, this skill, the agent's program), exit 1 when one fails. Exit code 3 means ivin is not running, or that this session's ivin serves no socket: ask the user to open ivin.
