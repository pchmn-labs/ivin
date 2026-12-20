# Antigravity's subagents are read from the transcripts Antigravity writes on disk

Over ACP, Antigravity reports nothing of a subagent but the tool calls that ask for permission, and never its end: `invoke_subagent` ends at once with no output, and in the Auto mode none of the subagent's calls arrive. Antigravity writes each subagent's transcript under `~/.gemini/antigravity-cli/brain/`, one line per finished step, with the id of the `invoke_subagent` call in the parent's first message to it. So the `agy` module follows the subagents a session lists there, and each becomes a task from that call to the response that calls no tool, its steps read from its transcript. ivin only reads these files, and never writes them.

A call that Antigravity reports both in the parent session and in the subagent's transcript shows only its approval in the turn. Antigravity reports no end for a subagent whose session ivin closes, so the provider ends that task as stopped itself.

## Considered options

- **The calls ACP reports, under the latest `invoke_subagent`**: rejected because the Auto mode reports none of them and the end is never reported, so the task would stay empty and running.
- **A tool call with no task, as Claude's foreground subagents**: rejected because an Antigravity subagent runs in the background, as Antigravity's own `/agents` panel shows it.

Revisit if: Antigravity reports a subagent's steps and end over ACP, or stops writing these transcripts.
