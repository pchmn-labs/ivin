# Antigravity's background commands are read from the files Antigravity writes on disk

Over ACP, Antigravity reports a command it moves to the background (`IsDaemon`, or one that outlives its `WaitMsBeforeAsync`) as a call that stays `in_progress`: no result, no task id, no process, no end. Without a task, the session goes idle and the idle stop ends Antigravity, which cancels the command. Antigravity writes the start in the session's transcript under `~/.gemini/antigravity-cli/brain/`, as a running step with the task id, the command line and the task's log, and the end as a message whose sender is the task id. So the `agy` module reads both: the start ends the call whose command line it names and starts a command task, and the message ends the task. Antigravity runs each command of a command line as its own child, leading its own process group, so a stop signals the groups of Antigravity's children that run at that moment and started since the task's call began, before the call of a later task. Times are known only to the second, so when a child could belong to two tasks, or the processes cannot be listed, the stop signals nothing and the task keeps running. As with subagents ([ADR-0041](0041-antigravity-subagents-are-read-from-the-transcripts-antigravity-writes-on-disk.md)), ivin only reads these files.

## Considered options

- **Ending the call at the turn's end and leaving the command alone**: rejected because the session would then go idle, and the idle stop would cancel the command.
- **Matching the step to the call by the order of the calls**: rejected because the transcript gives no call id; the command line names the call.
- **Ending the task when one process exits, as for OpenCode**: rejected because the process changes from one command of the line to the next.
- **Keeping the groups that run when the task starts**: rejected because a later command of the line starts in a group of its own.

Revisit if: Antigravity reports a background command's id, process or end over ACP, or offers a way to cancel a task.
