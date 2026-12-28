# ivin

The terms ivin's code, docs and tickets use.

## Language

**Project**:
A folder, or a `.code-workspace` holding several folders, opened in ivin with its settings. Each of its folders is a **project folder**, a git repository or not. Several projects are open at once in a window, each with its own tab bar.
_Avoid_: workspace, repo, root

**Trusted project**:
A project folder the user has allowed ivin to run git and agents in, with its worktrees.
_Avoid_: safe folder, allowed folder

**Checkout**:
The project folder's own git working copy, as opposed to its worktrees.

**Worktree**:
A linked git worktree of a project folder's repository, on its own branch, that a session can run in so it does not share files with other sessions.
_Avoid_: workspace, clone

**Working folder**:
Where a session's agent runs: the checkout, a worktree, or, on a project with several project folders, a folder ivin creates that holds one worktree per project folder that is a git repository, all on the same branch name. Several sessions may share one.
_Avoid_: cwd, workspace

**Shown folder**:
The folder a session's Files tab shows: its working folder, unless the user picks another of the project's checkouts or worktrees, which moves neither the agent nor the Changes tab.

**Session**:
One agent conversation, bound to a project, a working folder, a branch, a harness and its run options, and owning a transcript. Its status is preparing worktree, working, waiting (for an approval or a question), in background (no turn runs, but a task does), idle or failed. An **unseen** session is idle or failed since a turn that ended while it was not on screen in a focused window, and stays so until it is shown there or its tab is closed. An **archived** session is hidden from the sidebar, with no tab and no running agent, until the user restores it. A **first message failure** is the failure to send the first message a plugin or a mini-app gave when it created the session.
_Avoid_: conversation, chat, thread

**Child session**:
A **session** created from another one of its project, its **parent session**, by that session's agent or by the user. Each has its own transcript, harness and tab.
_Avoid_: linked session, subagent (which belongs to an agent), fork

**Harness**:
The agent CLI a session runs on, such as Claude Code or OpenCode.

**Run options**:
The model, effort and permission mode a session's agent runs with, among the values its harness offers. A **relaunch failure** is the failure of the first turn after they changed.
_Avoid_: settings (the word for ivin's own settings file)

**Transcript**:
The append-only list of a session's normalised events, each with a stable id, owned by ivin.
_Avoid_: history, log, conversation

**Event**:
One normalised entry of a transcript, such as a user message, a tool call or an approval request. A streamed token is not an event.
_Avoid_: message (for anything but a user or assistant message), log entry

**Recording**:
The file of each message a session's harness exchanged with its agent, before ivin decoded it into events, in the format of the harness's test fixtures.
_Avoid_: raw log, wire log

**Sender**:
Who sent a user message that the user did not type: another **session**, a plugin or a mini-app.
_Avoid_: origin, source, author

**Chain depth**:
How many messages between sessions led to a message: one more than the message that opened the sending **turn**, which is zero for a message the user typed.
_Avoid_: hop count, loop count

**Image marker**:
`[Image #N]` in a user message's text: where the session's image N stands.
_Avoid_: attachment, placeholder

**Pasted text**:
A long text the user pasted into the composer, which travels inside the message's text, marked so the agent reads it as pasted, and shows as a tile.
_Avoid_: attachment, snippet

**Quote**:
A message, or text selected in the transcript, that the user puts in a message to answer it; it travels inside the message's text and shows as a tile that leads back to where it comes from.
_Avoid_: reply, citation, reference

**Attached file**:
A file that is not an image, added to a message by a drop, a paste or the composer's + button; the agent reads it with its own tools.
_Avoid_: attachment, upload

**Transcript items**:
The read model derived from a transcript's events, which the UI and plugins read: a tool call with its result, a subagent with its steps, streamed text assembled.

**Task**:
A subagent or a command the agent runs in the background: it outlives the turn that started it, and its end makes the agent start a turn to report it. It belongs to the agent, so stopping the agent stops it.
_Avoid_: job, background job, process

**To-do list**:
The list an agent keeps of what it has to do, shown to the user while it works. Each **to-do** is pending, in progress, completed or cancelled, and only the agent changes it. A subagent has its own list.
_Avoid_: plan (a permission mode), checklist, step, task

**Turn**:
A user message that the agent reads while idle, and everything the agent does in answer to it, up to the next such message. The steers it reads on its way belong to it. Its **work** runs from its first item to its last tool call or thinking with text; its **answer** is the agent's text after that, once the turn has ended.

**Step**:
One sentence the agent writes in a turn's work and the tool calls and thinking that follow it, up to its next sentence. A steer heads a step too, and so does a thought from a harness whose thoughts head steps (OpenCode); any other thought is one of the step's rows.

**Steer**:
A user message the agent reads while a turn runs, when a tool call ends: it joins that turn instead of starting one. Until the agent reads it, it is **pending**.
_Avoid_: queued message, interjection

**Dropped turn**:
A turn the user interrupts before the agent has called any tool. It leaves the transcript and the agent's conversation, as if it had never been sent.
_Avoid_: rewind, undo, cancelled turn

**Drawing**:
A still page an agent writes in HTML, SVG and CSS with the `show_visual` agent tool, and that ivin shows in the transcript: a diagram, a timeline, a chart, a mock-up of a screen. The user can export it as one HTML file.
_Avoid_: visual, artifact, diagram (one kind of drawing)

**Prompt suggestion**:
The message the harness predicts the user will send next, offered in the empty composer once a turn ends.
_Avoid_: ghost text, autocomplete

**Approval**:
A request the user allows or denies in a session, together with that decision: the agent's, to run a tool, or a plugin's, such as an **allowed site**. One still open when its turn ends, or when the agent cancels the **agent tool** call that asked for it, stays unanswered.
_Avoid_: permission, permission prompt

**Question**:
A set of questions the agent asks the user in a turn, each answered by picking options or in the user's own words, together with the answers. One still open when its turn ends stays unanswered.
_Avoid_: prompt, survey

**Annotation**:
Typed, namespaced metadata attached to a session or a project, written by plugins, the CLI or the agent.

**Review comment**:
A comment the user writes on lines of a diff, kept per session until sent to the agent as a review or cleared.
_Avoid_: annotation (which is metadata written by plugins, the CLI or the agent)

**Skill**:
A folder of instructions an agent reads when its task calls for it. ivin ships its own, `ivin-settings`, `ivin-plugin` and `ivin-app`.

**Agent command**:
A skill or a command of the harness itself that the user runs by starting a message with `/name`, such as `/compact`. The harness runs it, not ivin.
_Avoid_: slash command, command (which is ivin's own)

**Tab**:
Belongs to one project and shows a session, with its transcript and composer, or a `page` view, at a position in the project's tab bar. A session has at most one tab; a session with none is **closed**. In **full width**, a tab's sub-views cover the main area.

**Tab group**:
**Tabs** of one project that the user, or the creation of a **child session**, put together, side by side in the tab bar and the Sessions list. It has a name and a colour, can be folded, and exists as long as it holds a tab.
_Avoid_: folder, stack

**View**:
Something a plugin shows, opened with parameters: a file, a diff, notes. It is identified by its plugin, its name and its parameters. Most views belong to a session; a `page` or `window` view belongs to none.
_Avoid_: panel, widget

**Placement**:
Where a view opens: for a session's view, as a sub-view, in the **side column**, in the sheet docked on the composer, or in a dialog; for a view outside any session, as a `page` in the tab bar or over the whole `window`.

**Sub-view**:
A view opened in a tab's own row, beside its chat or across the main area in full width.
_Avoid_: editor, pane

**Side column**:
The column at the right of a session's tab that holds the views opened there, stacked, and stays visible beside the chat and the sub-views, in full width too.
_Avoid_: right panel, right sidebar

**Terminal**:
A shell the user runs in a session's working folder, shown as a view. It is not restored after a relaunch.
_Avoid_: console, shell (for the view)

**Web link**:
An http or https address the user clicks in ivin, opened in a web page or in the default browser.

**Web page**:
A page of the web shown inside ivin's window, with no access to ivin.
_Avoid_: webview, browser tab

**Allowed site**:
A host name on which the user lets the agent read and act on **web pages**, for one session or always.
_Avoid_: site permission, whitelist

**Plugin**:
A folder with a manifest and up to two halves, a server half and a UI half, that adds a feature to ivin through the plugin API. ivin's own features are plugins too.
_Avoid_: extension, add-on

**External plugin**:
A plugin that ivin installed from a source it records, such as a git repository, and updates from that source. It runs only content the user trusted. A plugin the user writes or links in their plugins folder is not one.
_Avoid_: installed plugin, git plugin, remote plugin

**Mini-app**:
A web app with its own backend process, described by an `app.json` in a project's `.ivin/apps/` or in `~/.ivin/apps/`, that ivin starts and shows in a tab and that also runs without ivin. It is not a plugin and not a view; "app" alone means ivin.
_Avoid_: app, widget, tool

**Quarantine**:
The state of a user or project plugin whose server half runs alone in a worker of its own, so that a plugin that blocks stalls no other.

**Onboarding**:
The steps ivin shows on a first launch, before any project was opened.
_Avoid_: setup wizard, welcome screen

**Plugin event**:
Something that happened in ivin, such as a session created or a tab closed, that ivin tells the plugins and mini-apps listening to it by name. The arrival of an **event** of a transcript is one of them, `transcript.event`.
_Avoid_: event (alone, which is an entry of a transcript), hook

**Slot**:
A named place in the UI where plugins render their components, such as a session's badges.

**Contribution**:
One thing a plugin adds to ivin: a component in a slot, a command, a keybinding, a theme.

**Command**:
An action with an id and a title that the user or a keybinding can run, added by ivin, a plugin or a mini-app.
_Avoid_: method (which a plugin's code offers to other code)

**Method**:
A function a plugin offers, which another plugin, the window, a mini-app, the CLI or an agent calls by its id, such as `github.reference`. It takes arguments and returns a result, or fails with a code. A **protected method** is one that only its own plugin, or a plugin or mini-app that lists it in its permissions, can call.
_Avoid_: server command, command (which the user runs)

**Agent tool**:
A tool the agent can call through the MCP server ivin gives every agent: one of ivin's own, such as `link`, a **method** its plugin marked as one, or a **command** a mini-app described for the agent.
_Avoid_: MCP tool (which also names the harness's own), agent command (which is the harness's)

**Log**:
The file where ivin writes the raw errors of the server and the UI, for the agent debugging ivin.
_Avoid_: error log, journal

**CLI**:
The `ivin` command, which reaches the running app over its socket.
_Avoid_: ivin binary

**Theme**:
A named set of colours for the whole window, with a dark **variant**, a light one, or both. Some ship with ivin, and the user's are files of `~/.ivin/themes/`. Flat, Relief and the layout are not part of it.
_Avoid_: skin, colour scheme (which is light or dark), palette

**Keybinding**:
A key mapped to a command, possibly limited to one area of the window.
_Avoid_: hotkey
