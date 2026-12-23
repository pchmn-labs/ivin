# Session

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `session` module. The design shared by every module is in [the architecture](README.md).

## Messages and runs

- A message sent while the run is busy reaches the harness at once but the transcript only when the agent reads it, so the transcript never shows a message the agent has not taken. Pending messages go back to the composer when a run ends.
- Interrupting drops the turn while it is still droppable, so the user does not wait for the process to stop; the next run resumes from before it. The Claude harness must not pass `--resume-drops-turn`, which would refuse a resume the server already judged safe and fail every run after it.
- A stop that does not end its turn in time is forced, so the session cannot stay busy on a stuck process.
- A Stop names the turn the user saw, by the session's turn count, because a harness starts a queued message as soon as a turn ends, before the server has read that end. The server ignores a Stop once it is past that turn, and hands the harness the message that opened the turn, or, for a turn the agent opened itself, the last message read before it. The harness ignores it once the agent has started a later turn.
- Each session has one lock over its run, and the run's own end must never take it, because a stop holds it while closing the run. In the UI each send records its own failure and restores its own draft, because concurrent calls of one mutation atom share a result.
- A run ends one way whatever the cause (`endRun`): every step is attempted even when the one before it failed, so a failed step cannot leave the session busy.
- A session `in_background` is never stopped for being idle, since its tasks run in the agent.
- A prompt suggestion is never a transcript event, and a stored one must not outlive the turn it followed.
- The server knows nothing of screens or focus: a session becomes unseen when a turn ends (working, waiting or in background to idle or failed), and the UI marks seen the session whose chat it shows in a focused window, naming the status change it saw, so a later turn stays unseen. Closing a session's tab marks it seen on the server, after the agent is stopped, so the stop does not leave it unseen.

## Working folder and branch

- Before its first message a session runs in the checkout; the first message may ask for a new worktree. When git refuses, the message is not sent.
- A workspace session gets a working folder of worktrees at its first message ([worktree](worktree.md)). The agent gets the other folders as extra directories, its worktrees too, because Claude Code loads the skills of a subfolder only when it is one. A session started in the project folders' common parent keeps that folder, since the conversation resumes only where it started.
- A running Claude process keeps its folder until its turn ends, so a change of working folder, like a change of run options, stops it and resumes in the new folder; no in-process control request is used.
- An agent that resumes a conversation only in the folder it started in (OpenCode) starts a new one in the new folder, sent the old conversation's messages before the next one, and the transcript shows a folder line for it. A conversation is never replaced silently, except when ivin crashes during the hand-over.
- A session whose worktree git no longer lists keeps its transcript and refuses messages until the user picks another folder.
- **Following the agent's folder.** The server knows no tool names: the harness tells it what each tool call did. The session follows a worktree the agent created, moved or entered; creating or listing alone moves nothing. When a worktree the session adopted disappears, it goes back to where it was.
- After a shell command, the session takes the branch git has checked out in its folder, so a `git checkout -b` in place changes its branch without moving it. Other sessions in that folder keep theirs, so the branch's pull request is not linked to them.
- Switching to the default branch or fast-forwarding before the first message never merges or rebases, and neither runs while another session's agent works in the checkout.

## Child sessions

- Everything a child session's creation needs is checked before its approval: a harness or a run option it cannot have fails without asking the user.
- A child whose first message cannot be sent, such as when git refuses its worktree, is deleted: the agent that asked reads why, and may try again.
- A child the user creates starts blank, with the options and folder of any new session, and asks no approval. Its first message carries whether to tell the parent, since no sender says so; the server leaves the instruction out when the parent is archived or deleted by then. When the agent failed to start, the next message carries it again, since no agent read it.
- That instruction follows the user's text, because a harness runs a `/command` only at the start of a message.
- A deleted parent stays named in its children, so a child stays one and still asks before it creates a session.
- `ivin mcp` marks `send_to_session` as read-only, although it starts a turn: Claude Code's Plan mode would otherwise ask, and a child in it must report. ivin itself asks for the sends that need an approval.

## Title and run options

- The user's title always wins over the agent's and the first message's.
- A run option value the harness stops offering stays stored until changed.
- A new session takes, for each run option, the project's default, else the settings', else the harness's own; a default the harness no longer offers gives way to the harness's own. Its harness is the project's default, else the settings', else the first one installed, and changes only before the first message.
- What is tied to a session (a run, its tool kinds, its title, its agent commands) reads the provider of the session's harness; the skills are installed in each harness's skills folder.

## Archiving, deleting, background tasks

- Archiving and deleting end the agent's process whatever `tabs.stopAgentOnClose` says, then run the [worktree cleanup](worktree.md).
- A turn that ends while a task runs sets `in_background`, not `idle`; such a session counts as busy for checking out a branch.
- Every way a run ends stops each open task, so a task never outlives its run.
- OpenCode reports a subagent's end but not a background command's: the ACP provider ends a command's task when its process exits, and stops it by signalling that process.
- Antigravity reports neither a subagent's steps nor its end over ACP: its subagents are read from the transcripts it writes on disk ([ADR-0041](../adr/0041-antigravity-subagents-are-read-from-the-transcripts-antigravity-writes-on-disk.md)), and a subagent ivin stops ends as stopped once Antigravity closed its session.
- Antigravity reports a background command over ACP only as a call that stays running: its start and end are read from the files it writes on disk ([ADR-0044](../adr/0044-antigravity-background-commands-are-read-from-the-files-antigravity-writes-on-disk.md)), and a stop signals the process groups Antigravity started for it.
- ACP marks no end to a turn the agent starts itself, such as to report a task: the provider ends it once its updates stop for a few seconds with no call running, so the session can show a report as working then idle.

## Agent commands

- Claude's provider lists commands through a `claude -p` with `disableAllHooks`, so the folder's hooks do not run.
