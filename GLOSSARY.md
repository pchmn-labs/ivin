# ivin

The terms ivin's code, docs and tickets use.

## Language

**Project**:
A folder, or a `.code-workspace` holding several folders, with its settings. Each folder of a project is a **project folder**, and each is its own git repository, or none (a folder that is not a repository gets no worktree and no branch). A project opened from a `.code-workspace` keeps the file and reads its folders again each time. Several projects are open at once in a window, in order; one is selected, and each has its own tab bar.
_Avoid_: workspace, repo, root

**Trusted project**:
A project folder the user has said ivin may run git and sessions in, asked the first time the folder is opened. The trust covers the project's worktrees, and is never asked again for that folder.
_Avoid_: safe folder, allowed folder

**Checkout**:
The project folder's own git working copy, as opposed to its worktrees.

**Worktree**:
A linked git worktree of the project's repository, on its own branch, that a session can run in so it does not share files with other sessions. ivin creates them under `<project>/.worktrees/`; a session can also start in one made outside ivin.
_Avoid_: workspace, clone

**Working folder**:
Where a session's agent runs: the checkout, one worktree, or, for a project with several project folders, a folder ivin creates, under `~/.ivin/worktrees/<workspace name>/<branch>/`, that holds one worktree per project folder that is a git repository, all on the same branch name; a session on such a project gets it by default, from its first message, unless the user picks one project folder, whose checkout or worktree is then the working folder as on a project of its own. It is not a git repository itself; an `AGENTS.md` at its root says what its subfolders are. Several sessions may share a checkout or a worktree.
_Avoid_: cwd, workspace

**Shown folder**:
The checkout or worktree of a session's project that its Files tab shows, a workspace's working folder on a workspace: its working folder until the user picks another, which moves neither the agent nor the Changes tab. A picked folder lasts until the session moves to another working folder or ivin relaunches.

**Session**:
One agent conversation, bound to a project folder, a working folder, a branch, a harness and its run options. Its status is preparing worktree, working, waiting (on the user, for an approval or a question, and the session says which), in background (no turn runs, but a task does), idle or failed. Owns a transcript. Its title comes from its first message, first its first line, then a short title a small model writes from it, until the agent or the user renames it; the agent never replaces the user's. An **archived** session is hidden from the sidebar, with no tab and no running agent, until the user restores it; deleting a session erases it with its transcript.
_Avoid_: conversation, chat, thread

**Harness**:
The agent CLI a session runs on: Claude Code, Codex or an ACP agent.

**Run options**:
The model, effort and permission mode a session's agent runs with, chosen from the values its harness offers. A model may take only some effort levels, or none. A change applies from the next message; a turn already running keeps the options it started with. When the first turn after a change fails, the session carries a **relaunch failure**, which offers the options that last worked.
_Avoid_: settings (the word for ivin's own settings file)

**Transcript**:
The append-only list of a session's normalised events, each with a stable id, owned by ivin.
_Avoid_: history, log, conversation

**Event**:
One normalised entry of a transcript, such as a user message, a tool call or an approval request, stored as it streams. A streamed token is not an event.
_Avoid_: message (for anything but a user or assistant message), log entry

**Image marker**:
`[Image #N]` in a user message's text: where image N of the session goes. The composer and the transcript draw it as the image's marker; the agent reads the image right after it, except in a message that starts with an agent command, where each image comes before the text under its own marker.
_Avoid_: attachment, placeholder

**Pasted text**:
A text the user pasted into the composer that is longer than 20 lines or 3000 characters. It travels inside the message's text, between `<pasted-text chars="N">` and `</pasted-text>`, so the agent reads it as pasted. The composer and the transcript draw it as a marker and a tile, and open it as the `messages/pasted-text` view.
_Avoid_: attachment, snippet

**Transcript items**:
The read model derived from a transcript's events, and what the UI and plugin hooks expose: a tool call merged with its result and status, a subagent with its nested items, streamed text assembled.

**Task**:
A subagent or a command the agent starts in the background: it keeps running after the turn that started it ends, and its end makes the agent start a turn of its own to report it. It belongs to the session's agent, so stopping the agent stops it, and it is shown by the tool call that started it and by a session in the **in background** status. A subagent's steps are items under that call; a command's output is the file the agent writes it to.
_Avoid_: job, background job, process

**Turn**:
A user message that the agent reads while idle, and everything the agent does in answer to it, up to the next such message. The steers it reads on its way belong to it. Its **work** runs from its first item to its last tool call; its **answer** is the agent's text after that call, once the turn has ended. While the turn runs, that text is still part of its work.

**Step**:
One sentence the agent writes in a turn's work and the tool calls that follow it, up to its next sentence. A steer heads a step too, with the agent's next sentence under it. In a running turn, the last sentence heads a step before it has any calls.

**Steer**:
A user message the agent reads while a turn runs, when a tool call ends: it joins that turn instead of starting one. A message sent while the agent works is **pending** until the agent reads it. If the turn ends first, the message starts the next turn instead; if the user interrupts while it is pending, it goes back to the composer unread and the turn goes on.
_Avoid_: queued message, interjection

**Dropped turn**:
A turn the user interrupts before the agent has called any tool. It leaves the transcript and the agent's conversation, and its message goes back to the composer, as if it had never been sent.
_Avoid_: rewind, undo, cancelled turn

**Prompt suggestion**:
The message the agent predicts the user will send next, offered in the empty composer once a turn ends. The user takes it with Tab or →; it goes away when a message is sent or a turn starts. The harness makes it; the user turns it off in ivin's settings or in the harness's own.
_Avoid_: ghost text, autocomplete

**Approval**:
An agent's request to run a tool that the user allows or denies, together with that decision. It is open until decided, and the session waits meanwhile. When its turn or run ends first, it stays unanswered.
_Avoid_: permission, permission prompt

**Question**:
A set of questions the agent asks the user in a turn, each with options to pick (one, or several when the agent allows it) or an answer in the user's own words, together with the answers given. It is open until answered or declined, and the session waits meanwhile. When its turn or run ends first, it stays unanswered.
_Avoid_: prompt, survey

**Annotation**:
Typed, namespaced metadata attached to a session or a project, written by plugins, the CLI or the agent.

**Review comment**:
A comment the user writes on lines of a file's diff in the All changes tab, kept per session until the user sends the review to the agent or clears it. It keeps the lines it was written on, to tell when they have changed since.
_Avoid_: annotation (which is metadata written by plugins, the CLI or the agent)

**Skill**:
A folder of instructions an agent reads when its task calls for it, in the harness's user skills folder. ivin ships its own, `ivin-customize` and `ivin-plugin`, and installs them there; a skill of the same name that ivin did not write is left as it is.

**Agent command**:
A skill or a command of the harness itself that the user runs by starting a message with `/name`, such as `/compact`; the harness runs it, ivin only lists them in the composer. Each says whether it is a skill and where it comes from: the project, the user, a plugin or the harness.
_Avoid_: slash command, command (which is ivin's own)

**Tab**:
Belongs to one project and shows a session, with its transcript and composer, or a `page` view. A session has at most one tab, and so has a `page` view in a project. A tab has a position in its project's tab bar, and the project remembers its selected tab. Beside its session, a session's tab shows its sub-views; in **full width** they cover the main area, and a Session tab in their row shows the session's chat. A session with no tab is **inactive**, listed under "Inactive sessions" in the sidebar.

**View**:
Something a plugin shows, opened with parameters: a file, a diff of a file, notes. Most views are for a session; a view placed as a `page` or over the `window` belongs to none. A view is identified by its plugin, its name and its parameters; opening an equal view selects the one that is open. The app's own views belong to the `files` and `changes` plugins. A session's views close when it moves to another working folder.
_Avoid_: panel, widget

**Placement**:
Where a view opens. A session's view opens as a sub-view of the session's tab, as a tab of the sheet docked on the composer, or in a dialog. A view outside any session opens as a `page`, a tab of the project's tab bar that fills the main area, or over the whole `window`, as the settings page does. The plugin declares the placements a view can open in, all of one side, and its default; the user's setting for the view, then the caller, then the default pick one of them.

**Sub-view**:
A view opened in a tab's own row, beside its chat or across the main area in full width. A tab keeps its sub-views in the order they were opened, with one selected, and shows them again after a relaunch unless the view declares it does not restore.
_Avoid_: editor, pane

**Terminal**:
A shell the user runs in a session's working folder, shown as the `terminal/shell` view. It keeps the folder it opened in after a `cd`, and keeps running while the user is on another session. It closes with its view, its session's tab, its project, or when the session moves to another working folder. Terminals are not restored after a relaunch.
_Avoid_: console, shell (for the view)

**Web link**:
An http or https address the user clicks in ivin: in an answer, on a session's card, in the terminal, in a plugin's view. It opens in a web page beside its session or in the default browser, as the setting "Open web links in" says, and ⌘-click opens it in the other one.

**Web page**:
A page of the web shown inside ivin's window, by the `browser/page` view or by a plugin's `WebPage`. Every web page shares one storage, kept across relaunches and apart from the rest of ivin, and has no access to ivin.
_Avoid_: webview, browser tab

**Plugin**:
A folder with a manifest and up to two halves, a server half and a UI half, that adds a feature to ivin through the plugin API. ivin's own features are plugins too.
_Avoid_: extension, add-on

**Quarantine**:
The state of a user or project plugin whose server half runs alone in a worker of its own, so that a plugin that blocks stalls no other. A plugin enters it when its files change or when it blocks or stops the shared worker, and leaves it after 10 minutes with no change and no block. One that blocks its quarantine worker is disabled.

**Onboarding**:
The steps ivin shows on a first launch, before any project was opened: the agent it found, the plugins' checks, three settings, then opening a project. Finished or skipped once, it shows again only through the Show onboarding command.
_Avoid_: setup wizard, welcome screen

**Slot**:
A named place in the UI where plugins render their components, such as a session's badges.

**Contribution**:
One thing a plugin adds to ivin: a component in a slot, a command, a keybinding, a theme.

**Command**:
An action with an id and a title that the user, a keybinding, the CLI or a plugin can run.

**Log**:
The file `~/.ivin/logs/ivin.log`, one JSON line per raw error of the server or the UI, written for the agent debugging ivin. A plugin's errors are not in it.
_Avoid_: error log, journal

**CLI**:
The `ivin` command, which reaches the running app over its socket. ivin puts it on its agents' `PATH`; a link in `/usr/local/bin` or `~/.local/bin` puts it in the user's shell too.
_Avoid_: ivin binary

**Keybinding**:
A key mapped to a command, possibly limited to one area of the window.
_Avoid_: hotkey
