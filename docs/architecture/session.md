# Session

What the design adds to the [glossary](../../GLOSSARY.md)'s terms in the `session` module. The design shared by every module is in [the architecture](README.md).

## Messages and runs

- A message sent while the run is busy reaches the harness at once but the transcript only when the agent reads it: until then it is a pending message, so the transcript never shows a message the agent has not taken. Pending messages go back to the composer when a run ends.
- Interrupting drops the turn while it is still droppable: the server erases the turn and returns the prompt to the composer, so the user does not wait for the process to stop. The dropped turn's id is kept so the next run resumes from before it; the Claude harness must not pass `--resume-drops-turn`, which would refuse a resume the server already judged safe and fail every run after it.
- A stop that does not end its turn in time is forced, so the session cannot stay busy on a stuck process.
- Each session has one lock over its run, and the run's own end must never take it, because a stop holds it while closing the run. In the UI each send records its own failure and restores its own draft, because concurrent calls of one mutation atom share a result.
- A run ends one way whatever the cause (`endRun` and what it calls): every step is attempted even when the one before it failed, so a failed step cannot leave the session busy.
- An idle agent is stopped after `agents.stopWhenIdleMinutes` unless something holds it; a session `in_background` is never stopped, since its tasks run in the agent.
- A prompt suggestion is never a transcript event, and a stored one must not outlive the turn it followed.

## Working folder and branch

- Before its first message a session runs in the checkout; the first message may ask for a new worktree. The window sets the `preparing worktree` status as the message leaves, and the transcript holds the place of the `working_folder` line so nothing moves. When git refuses, the message is not sent.
- A workspace session starts with the workspace file as its working folder and gets a working folder of worktrees at its first message ([worktree](worktree.md)). The agent gets the other folders as extra directories, its worktrees too, because Claude Code loads the skills of a subfolder only when it is one. A session started in the project folders' common parent keeps that folder, since the conversation resumes only where it started.
- Before the first message in a workspace, file use cases read the project folders; afterwards Files and Changes show one node per repository.
- A running Claude process keeps its folder until its turn ends; a change of working folder takes effect by stopping it and resuming in the new folder.
- A session whose worktree git no longer lists is marked as having a deleted working folder: it keeps its transcript and refuses messages until the user picks another folder.
- **Following the agent's folder.** The server knows no tool names: the harness tells it what each tool call did (`toolActivity`, `toolKind` on the port). The session follows a worktree the agent created, moved or entered; creating or listing alone moves nothing. When a worktree the session adopted disappears, it goes back to where it was.
- Switching to the default branch or fast-forwarding before the first message never merges or rebases, and neither runs while another session's agent works in the checkout.

## Title, citation, run options

- `title_source` records who set the title; the user's choice always wins over the agent's and the first message's.
- A failure reading the first message for a title or citation goes to the log only. The core knows no forge: the forge's plugin turns a `citation` annotation into a link.
- Run options are listed by each provider, and a value the harness stops offering stays stored until changed. A change applies by stopping the process and resuming with the new options; no in-process control request is used.

## Archiving, deleting, plugins

- Archiving and deleting end the agent's process whatever `tabs.stopAgentOnClose` says, then run the [worktree cleanup](worktree.md).
- A server plugin hears of a session's life through `ctx.sessions` (`PluginBridge`), which fires nothing for a publish equal to the last one it gave.

## Background tasks

- A turn that ends while a task runs sets `in_background`, not `idle`; a session in background counts as busy for checking out a branch.
- Every way a run ends stops each open task and empties `backgroundTasks`, so a task never outlives its run. A task's output file path is never stored.

## Agent commands and composer

- A message starting with `/name` goes to the agent as typed. Claude's provider lists commands through a `claude -p` with `disableAllHooks`, so the folder's hooks do not run.
- Pasting a message copied from a transcript is recognised by its images (`copiedHtml`, [transcript](transcript.md)); any other HTML pastes as plain text.
