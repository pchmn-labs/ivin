# Design System: ivin

The design the UI follows. Values (colours, sizes, radii, durations) live in `packages/kit/src/theme/tokens.css` and in each component's CSS; this file holds the rules and the reasons that code does not say. How code is written for the UI: `docs/conventions/ui.md`.

## Overview

**Creative North Star: "The Quiet Workbench"**

ivin uses the layout every agent app ships: a project and session column, a tab bar, a transcript, a composer. It is finished to the level of Linear, Zed and Raycast, with fewer facts per row than Linear. The look is calm and flat by default, built for a window that stays open all day; the `window.surface` setting can give it a slight relief. Neutrals are tinted from the app icon's forest greens. Yew green is the one accent. Amber appears only when the user is needed, and the icon's red cursor only when something failed.

The design does without dense dashboards, IDE chrome and decoration.

- **Tokens carry everything.** Every colour, size, radius and duration is a `--iv-` custom property, so a theme changes the app by overriding variables. The built-in theme, "forest", has a dark and a light variant and follows `prefers-color-scheme`, which the `window.colorScheme` setting keeps on the system appearance or forces to light or dark; `data-theme` also forces one. Reasons: [ADR-0002](docs/adr/0002-design-system-on-base-ui-and-css-custom-properties.md).
- **Plugins get the same components as the app.** Only through `@ivin/plugin-api`; a plugin imports no UI library and no icon set.
- **Flat or slight relief, tinted neutrals.** Depth comes from the ground tones (`--iv-bg-window`, `--iv-bg-subtle`, `--iv-bg`, `--iv-bg-card`, `--iv-bg-raised`) and hairlines; in Relief, also from the `--iv-depth-*` shadows. Reasons: [ADR-0031](docs/adr/0031-flat-and-relief-are-a-setting-whose-tokens-every-control-and-surface-always-uses.md).
- **One accent, two signals,** each with a single job: amber for "the user must answer", red for "something failed".
- **Native type.** System UI type with mono for code, commands and paths.
- **Transcript rows are cheap.** Every loaded row is in the page and the browser draws only those near the view, so a row's look stays a block, text, a disclosure or a code block.

## Colors

The palette is green-tinted neutrals, one yew-green accent (`--iv-accent`), an amber signal (`--iv-attention`), a cursor-red signal (`--iv-danger`), six project hues (`--iv-project-hue-0` to `-5`) and the harness marks' brand colours. Each colour has a light-theme counterpart in `tokens.css`.

- **Prose** (`--iv-text-prose`) is the transcript's text colour: slightly dimmer than `--iv-text` in dark, to soften long text; image chips and a Markdown table's first column keep `--iv-text`.
- **Raised ground** (`--iv-bg-raised`) is for controls, the composer, sheets, menus, tooltips and dialogs. A Markdown table body, the "Changed N files" card and the `/usage` card take half of it, because a full raised ground reads as the user's bubble (`--iv-bubble`).
- **Project hues** identify projects and mini-apps, and nothing else. A project's creature or letter takes one, chosen from its name unless the user picked another. A mini-app's tile takes the hue its `app.json` names as `accent`, else one chosen from its folder. Each hue has a `-hover` and a `-contrast` variant, for a mini-app page that takes it as its accent; that page's tinted neutrals take the hue too ([ADR-0040](docs/adr/0040-a-mini-apps-accent-tints-its-whole-page.md)).
- **Git status hues** (`--iv-git-*`) and syntax hues (`--iv-syntax-*`) are drawn from the project hues; a pull request's icon takes its colour from the state alone (open, draft, merged, closed), and a failed check shows in the corner dot, never in the icon.
- **Harness marks** keep their harness's brand colour in every theme. OpenCode's mark, black or white in its brand, takes the text colour. A harness with no mark shows the neutral agent mark.

### Named Rules

**The One Accent Rule.** Yew green marks focus, selection, the primary action, "working" and an unseen session's check (`--iv-status-done`). It never decorates. The rule holds per page: a mini-app's page whose `app.json` names an `accent` has that project hue as its one accent, in place of yew green, and its neutrals are tinted from that hue instead of the forest greens. Inside the transcript, a running turn's ring takes the faint text colour of its line.

**The Amber Asks, Red Fails Rule.** Amber marks only what needs the user (waiting, an approval, an outdated draft); cursor red marks only what went wrong (error, failure, a destructive item). A status colour goes through `--iv-status-working`, `--iv-status-waiting`, `--iv-status-idle`, `--iv-status-done` or `--iv-status-failed`, never a raw colour. An approval is a question, not a fault, so it never takes red. The context ring and the context's tokens stay muted at every share. A limit of the account's usage is the one exception, since a full limit stops the agent: its meter and its share on the status line turn amber from 60 % and red from 80 %.

**The Token-Only Rule.** No colour, font or size outside the `--iv-` tokens. A derived tint is a `color-mix()` on a token. The only literal colours are a harness mark's brand colour and a file icon theme's icons.

**The Dashed Amber Rule.** A dashed line in `--iv-attention-outline` means "the user must answer": a waiting session row, the approval and question sheets, a plugin waiting for trust, a missing `SetupCheck`. Nowhere else. A solid red line means an error, not a question.

## Typography

System UI font for body copy and `ui-monospace` for mono. Text keeps macOS's default rendering: no `font-smoothing` override, which would thin the strokes. Mono marks anything the user could type or paste: code, commands, file paths, the command an approval asks about.

Weights are 400, 500 and 600 only. Times, counts and costs use tabular figures.

### Named Rules

**The Native Type Rule.** Body copy is the app's body size. Hierarchy comes from weight and muted tones, not size jumps. The largest size appears only inside Markdown and on the onboarding's step titles. The transcript is the one place set larger, for long answers; its tokens are scoped to it, so the same `Markdown` and `CodeBlock` keep the smaller sizes elsewhere.

**The Fade Rule.** A single line of text too long for its place is cut with a fade, not an ellipsis, and text that fits does not fade. A path is cut at its start, so it keeps the folder it ends in. Text clamped to several lines ends with an ellipsis. A label cut this way shows in full in a tooltip, except in a row of the Changes list: a hover widens the row past the sidebar, with its counts and its Discard button at the new end.

## Layout

The window is a sidebar and a main area. The `window.layout` setting lays them out in **Floating cards** (the sidebar and the top row sit on `--iv-bg-card`; only what fills the main area floats, the chat and the files card each as their own card on `--iv-bg`, with a hairline, and no shadow unless Surfaces is Relief; the selected tab takes the card's hairline, and its ground in light; in dark a slightly lighter fill (`--iv-tab-selected-bg`), so the selected tab stands out) or **One plane**, the default (nothing floats; the sidebar is a column on its own ground and meets the main area at a hairline). The sidebar's top row and the tab bar share one height in both, and in One plane one hairline. Everything else works the same in both layouts.

- **The top row.** Over the sidebar: the traffic lights and the sidebar toggle. Back and Forward sit at the sidebar row's right end in One plane, where a hairline closes that row, and lead the tabs in Floating cards, where nothing marks the sidebar's edge on the ground (the `window.historyButtons` setting hides them; ⌘[ and ⌘] still work). Over the main area: the tabs, whose **+** starts a session. With the sidebar hidden, the main area's top row starts with the toggle, Back and Forward, Go to session and the project select, whose menu then also holds the project's actions.
- **The project row.** The sidebar's first row, as tall as the top row so it lines up with the files card's row of tabs: the project select, whose menu lists the projects and Open folder, then the sidebar's panel tabs, then Project actions (Archived sessions, Change icon, Close). New session is the tab bar's **+** and ⌘N; Go to session sits on the Sessions heading and ⌘K.
- **The sidebar's foot** holds the projects. The strip scrolls, fading the end that has projects beyond it, and keeps Open folder, Update (when one is ready) and Settings at its end; the rail keeps Update and Settings at its foot, Update as an icon. When agents have updates, their marks come before Update and open the list that updates them, and Update is an icon in the strip too.
- **Spacing** is a 4px grid (`--iv-space-1` to `--iv-space-10`). Layout gaps go through `Stack`. Screens and plugins carry no inline styles: layout goes through `Stack`, `Block` or a CSS file beside the screen.
- **Sidebar tabs and panels.** Each `sidebar.panel` is an icon tab in the project row (`puzzle-piece` when the panel names no icon), its name and key in a tooltip and its badge, such as the Changes count, on the icon's corner. A panel has no row of tools above it: its actions sit on the heading of its first section (Go to session on Sessions, View all changes on the first group of Changes) or, in Files, on the working folder's row. The sidebar body follows `sidebar.layout` (project strip or rail). The `sidebar.bottom` slot is not drawn when no contribution renders. The built-in plugins `default-sidebar` and `default-tab-bar` draw the sidebar's and the tab bar's content in the `sidebar.body` and `tabBar.body` slots; a plugin that replaces them builds on the same host components (`ProjectSelect`, `ProjectRail`, `ProjectStrip`, `Tabs`, `Tab`, `Split`, `Collapsible`) and styles only their spacing and layout, from the `--iv-` variables.
- **Transcript and composer** share one centred column, at most `--iv-content-width`.
- **Transcript scroll.** It opens on its end, or where the user had scrolled it, and follows its end while the agent works. Scrolling up, or folding or unfolding anything, stops following; scrolling back to the end resumes it. Scrolled up, it stays put while the agent writes. It shows no scrollbar: the column of marks shows the place instead.
- **The transcript's right gutter** holds the marks (one per user message that starts a turn) and the session's action buttons (`ctx.sessionActions.add`, launchers). At rest each is a small dot; they open when the pointer is in the gutter or the focus is on them. The buttons come first in the keyboard order, then the marks as one tab stop. Escape closes the mark card before it can stop the agent.
- **Message actions.** A row of actions under each user message and each ended turn's answer is always as tall as when shown, so showing it moves nothing. It holds at most three controls: with more than three actions, the third control is a menu that holds the rest. It shows on hover or focus only. `transcript.messageActions` can float it instead of reserving the room.
- **The session header.** The chat's first row, as tall as the files card's row of tabs and like it without a hairline: the project's name, a slash and the session's full title, then its menu (the tab's session actions) on the left, the session's action buttons on the right, and between them the `session.header` contributions, one line in the width the title leaves, cut when there is none. In full width the files card's row takes its place, the `session.header` contributions are not drawn, and the action buttons go back to the transcript's side lane, in a pill over the messages.
- **Sub-view area (the files card).** A tab with open files shows them beside the chat, or in full width over it, on the chat's ground (`--iv-bg`) in both layouts. The chat keeps a minimum width (`--iv-chat-min-width`). The open files, the selected one and the mode survive a session switch and a relaunch. In full width, selecting Session shows the chat; selecting a file hides the chat but keeps its scroll and draft.
- **The agent on a web page.** While an agent tool acts on a page on screen, a 2px accent line slides along the page's top and the address bar shows a robot, "Agent" and the action in place of the address, until about 1.2s after the last call. A click, typing or a key press on an element first moves the agent's cursor there (a slim pointer in `--iv-agent-cursor` with a white edge, so it reads on any site), then outlines the element in the accent with a tooltip-style label; the input goes to the page once the cursor has landed. A screenshot shows a "Screenshot sent to the agent" card at the page's bottom right, after the capture. With reduced motion nothing slides or glides and the action does not wait. A page off screen is never brought forward: its tab's icon turns into an accent robot instead (`ViewLive.activity`).
- **A part of the window that fails while drawing** keeps its shape: its area shows an `ErrorMessage` with Retry in place of its tabs, over a skeleton. The sidebar stays usable when the main area fails. The raw error goes to `ivin logs`, never on screen.
- **Resize handles** (sidebar, files card, sheets) work by drag and by arrow keys once focused, and a double-click returns to the default. The size is kept between launches.

## Elevation & Depth

The `window.surface` setting chooses **Flat**, the default, or **Relief**. In Flat the app is flat at rest: depth comes from the ground tones and hairlines. In Relief, controls look slightly raised, fields slightly sunken, and the composer and cards sit a little above their ground.

### Named Rules

**The Overlays-Only Rule.** `--iv-shadow-overlay` means "this floats above the window": menus, tooltips, dialogs and the cards that open from a hover or a click. `--iv-shadow-raised` is the only other shadow, for a small thing on top of the content inside the window: a selected rail button, a notification, the transcript's side pills. Blocks, the cards of Floating cards, the composer, the action sheet, rows and buttons never cast one of these two. A zero-blur shadow that stands in for a border is a line, not elevation. A dialog adds `--iv-backdrop` and a strong hairline.

**The Relief Tokens Rule.** A secondary button and a select trigger take `--iv-depth-control`, and `--iv-depth-control-press` while pressed; a primary button takes `--iv-depth-primary` and `--iv-depth-primary-press`, whose highlight is tinted by the accent so it draws no pale rim; the selected segment takes `--iv-depth-segment` on `--iv-segment-selected`, which in light Relief is a white thumb rather than `--iv-bg-active`. A switch sinks its track (`--iv-depth-switch-track`) and raises a pale thumb (`--iv-depth-switch-thumb` on `--iv-switch-thumb`). A field takes `--iv-depth-field`, and a surface that frames content (a `Block`, the composer, a Markdown table, the "Changed N files" card) takes `--iv-depth-surface`, and the chat and files cards that float in Floating cards take the deeper `--iv-depth-panel`, in both modes, and in Relief a border lit from above (`--iv-panel-edge-*`: brighter on top than at the bottom in dark) and, in light, a pale line just inside its top edge (`--iv-panel-highlight`); the selected tab of the top row takes the same line and `--iv-depth-panel`, and its own edge (`--iv-tab-edge-*`), dimmer in dark because a short tab keeps its top tone all the way down: in Flat they draw nothing. In Relief, the composer, a secondary button and a select draw their `--iv-border-strong` lit from above (`--iv-border-strong-lit`), which stands in for their top highlight in dark, and the other surfaces their `--iv-border` (`--iv-border-lit`), brighter on top than at the bottom in dark and unchanged in light; the composer drops it while it holds the focus, for its focus border. A menu, a dialog, a popover card and the pills of the session's actions and of the message marks take `--iv-border-strong-lit` too, but no depth token: an overlay keeps `--iv-shadow-overlay`. A notification takes the composer's `--iv-depth-surface`, in place of `--iv-shadow-raised`, and `--iv-border-strong-lit`, the edge lightly tinted by its kind's colour. A ghost button, a row, the user's bubble, a plain `Block` and a tooltip take no depth token; the bubble's lit edge is drawn inside it, tinted from the accent and its own ground, and even all round in light like the other edges. A rule that adds another shadow lists the token beside it.

## Shapes

Corners come in three sizes (`--iv-radius-sm`, `-md`, `-lg`) plus `--iv-radius-card` for the surfaces that frame the app, and `--iv-radius-notification`. The user's bubble keeps a small corner at the bottom right, toward the user's side. Borders are 1px. A project creature is a flat shape in the project's hue (a round, square, ghost or bean body, with pointed ears, round ears, an antenna or nothing on top), its eyes cut through. Its letter, picked in the icon picker in place of the creature, is the name's first letter on a tint of the hue in a rounded square; a project's own image takes the same square.

## Components

Components live in `packages/kit/src/<component>/` for the primitives a mini-app also gets (`@ivin/kit`), and in `packages/ui/src/core/components/<component>/` for the rest, one folder each, built on Base UI where behaviour matters (menu, dialog, tooltip, tabs). Plugins get them through the `HostComponents` in `packages/plugin-api/src/components/host-components.ts`, which take data rather than compound children. The icons go through `Icon` by name, in Phosphor regular weight; the glyphs inside a status disc are Phosphor's bold ones, which stay legible at a few pixels. A screen or plugin asks for a name and never imports an icon.

### Choosing a component

Pick by what the user does.

| When the user… | Use | Not |
|---|---|---|
| runs one action from a short list behind a button (Rename, Archive, Delete…), or picks one of a few choices there with a check on the current one | `Menu`; `ContextMenu` for the same list on a right click | `Select`, whose field shows the current value |
| picks a value under the composer (working folder, branch) | `ComposerMenu` | `Menu`, which has no search field or footer |
| sets several values side by side from one button, each from a short list (the run options) | `ColumnMenu` | one `ComposerMenu` per value |
| sets a value in a form, among a few fixed options | `Select` | `Menu`, whose button does not show the current value |
| answers an approval | `ActionSheet` on the composer, holding an `OptionList` | `Dialog`, which hides the transcript the approval depends on |
| answers the agent's questions | `ActionSheet` on the composer, with `Steps` in its title row and a `ChoiceList` | `OptionList`, which has no check boxes, descriptions or own answer |
| confirms an action that cannot be undone, or fills a short form before one | `Dialog` | `ActionSheet`, which only carries what the composer waits on: an approval, the agent's questions, a failed relaunch, a first message that was not sent |
| reads more of a cut label, a command or a path | `Tooltip` | a tooltip holding a button or a link |
| checks several rows of a list, for one action on all of them (the Worktrees dialog) | `Checkbox` on each row | `ChoiceList`, which answers a question |
| browses items to open or act on (sessions, archived sessions) | `ListRow`, inside a `ListSection` when the list is grouped | `OptionList`, which submits one choice |
| browses nested items that open level by level (a folder's files) | `Tree` | nested `ListRow`s, which are not virtualised and do not take the arrow keys |
| narrows a list or a tree by typing | `SearchField` above it | a `TextField`, which has no magnifier and does not empty on Escape |
| reads the lines of many files that match a search, grouped by file | `TextSearchResults` | a `ChangeList` or `ListRow`s, which show no lines |
| completes a word typed in the message (a skill or command after `/`) | the message field's completion sheet, which the field's keys drive | a `ComposerMenu` or a `QuickPick`, which take the focus out of the field |
| jumps to one item among many by typing its name, from anywhere (a file, a session, a command) | `QuickPick`, opened by a command | a `Dialog` holding a field and a list |
| reads why a panel's list shows nothing or only part (no changes, an empty folder, no session on screen, a cut list) | `EmptyMessage` in place of the list or beside it | a bare `Text`, which starts further left than a `ListSection`'s label |
| sees that an action failed | `ErrorMessage` under what failed, with Retry when retrying can work, and a `CodeBlock` when there is output to read (git's) | a danger `Block`, which is for an error in the transcript |
| sees that a command run from a key failed and its target is hidden, that an update is ready to install, or that a plugin has something to say that no screen shows | `notify`, which draws a `Notification` in the corner of the session's chat | an `ErrorMessage`, which needs the screen the failure belongs to |
| reads code or a command's output | `CodeBlock`, inside a `Disclosure` when it is secondary, as tool output is | `Markdown`, which is for the agent's answer |
| sees a session's status | `SessionMark` | `StatusMark`, which shows no harness |
| sees which agent runs a session whose mark is already on the row (a Working panel row's detail) | `HarnessMark` | a second `SessionMark` or `ProjectMark`, which repeats the project's icon |
| turns a setting on or off, applied at once | `Switch` | a checkbox, which reads as a choice to submit later |
| switches one view between two or three ways of showing the same thing (an SVG's image and source) | `Segmented` | `Tabs`, which head a panel of their own |
| narrows a list to one of several groups of its rows, each with its count (a repository's changes) | `Chips` above it | `Segmented`, a bordered box that does not wrap and has no counts |
| sees a short status, such as a pull request's checks | `Pill` | a `Block` |
| sees the state of a pull request or issue on a row or a tab | `StatusTile` | `StatusMark`, which is a labelled dot |
| sees whether something ivin needs is installed (onboarding, plugin steps) | `SetupCheck` | a bare `Text` |
| sees a reference to an issue or pull request in a message | `ReferenceChip` | a link |
| sees a usage or context share | `MeterCard` | a custom bar |
| opens more about a value of the composer's status line (the account's usage) | `StatusPopover`, a popup above the status line | a `Dialog`, which takes the focus away from the session |
| sees the keys a surface offers | `KeyHints` in its footer, `KeyCap` for one key (a plugin uses `KeyHints` with one entry: `KeyCap` is not in the plugin API) | the key written as text |

### Rules that apply to several components

- **Buttons.** One primary button per surface (yew fill). Secondary is the raised ground with a strong hairline. Ghost (transparent, muted) is for toolbars, shell and row actions. Danger is for destructive actions. Hover changes the fill only. A disabled control takes `--iv-opacity-disabled`.
- **Focus** is the global yew outline; a field's border turns to the focus colour mixed over the strong hairline, as the composer's does. A value that cannot be used turns the field red.
- **Rows and tabs.** A row's actions show only on hover, keyboard focus, or while their menu is open. The tab bar, the files card's row and the view sheet's row draw tabs with one `Tab` component, so the cut title, the close button and the keys behave alike. A tab's close button is for the mouse: out of the Tab order and hidden from screen readers; a middle click and a Close menu item close too. Tabs reorder by drag and by `tab.moveLeft` and `tab.moveRight`; ⌘W closes the selected tab and never the window.
- **Menus** (`Menu` and `ContextMenu`) name each action in words alone, with no icon: in a menu of Close variants, icons only repeat the words. An item that stands for a thing, such as a project, leads with that thing's mark, and the other items keep an empty slot beside it. A menu is as tall as its items and scrolls only when the window leaves no room. A list of more than ten rows gets a search field, focused on open. A composer menu opens above its button; with too little room its list shrinks, it never opens below.
- **Dialogs** are never taller than the window: the body scrolls and the actions stay in view. A dialog that confirms something destructive focuses Cancel first, and its primary action names what is lost ("Stop and archive", "Close without saving").
- **Key hints** are `KeyHints` everywhere a surface lists keys: an arrow or Enter is an icon, never a Unicode character, and its accessible name says the key; its action is one capitalised word.
- **Tooltips** open after a delay; while one is open, the next opens at once.
- **Motion.** Menus, tooltips and dialogs fade and scale in on `--iv-ease-out`; sheets slide in over `--iv-duration-base`. Reduced motion removes every movement, except the loader spinner and the session mark's Working spinner, which keep spinning so a waiting screen never looks stuck.
- **Failures and empty states.** Every list that can fail shows an `ErrorMessage` with Retry in place of the list, or above a list that already has rows ("may be out of date"). A list that is empty or cut says why, in plain words, through `EmptyMessage`. A failed action shows its message under the thing it acted on, with Retry when a second try can work.
- **Unsaved edits and running agents.** Anything that would stop a running agent or drop unsaved edits (close, archive, delete, close project, discard) asks first in a `Dialog` that lists what is lost.

### Session mark and status

The session mark is the signature of the session list: the harness mark with a small overlay for the status, always with a hidden label for screen readers. Working is a spinner, waiting a disc with "!" (an approval) or "?" (the agent's questions), failed a hollow red ring, in background a breathing grey disc, an unseen idle session a green disc with a check cut out (popping in from half size, and never on the session on screen in a focused window), idle no overlay. On a tab and a sidebar session row the project's icon leads instead, so the project reads at a glance: the harness mark sits in a circle at its bottom-right corner while idle, the status takes that corner otherwise, every corner centred on the same point whatever its size, and while it works a spinner as large as the idle icon rings a smaller one. The icon is cut around the corner, so nothing shows through it. A tab's icon sits as far from its left edge as from its top and bottom. A session waiting on the user takes the waiting row style (dashed amber outline and wash, unless selected).

### Message bubble and blocks

Only the user's message is a bubble, and a subagent's prompt at the top of its detail. A user message that starts a turn is a bubble as wide as its text, on the right; it stops short of the room an answer's row of actions takes, except in a narrow column, where it keeps three quarters of it. A message sent while the agent works stays on the left, in the turn's steps. The working folder line ("Started in a new worktree on…") sits on the right too, ending where the bubble ends, since the user picked the folder before sending; the other session lines (a run option change, a compaction) stay on the left. The agent's answer is plain Markdown with no speaker label and no bubble. A `Block` is the box for a transcript item: plain, subtle (the default), accent, danger (for errors), or bubble.

### Composer

- The composer is one surface; sheets (action sheet, completion sheet, view sheet) dock on its top edge and share it, the composer's top corners going square. In an attention sheet the dashed amber edge runs between the sheets. Plugins dock a sheet on it through `composer.above`.
- While the agent works (not while it waits on the user or rests on background tasks), the border shows the working animation; it stands still under reduced motion.
- A draft (text, images, pasted texts, attached files) survives a session switch. Text the user removed stays removed when they come back.
- Run options show by the names the harness gives them, never by what the harness takes. Picking a model whose effort levels leave out the current one moves the effort to the closest lower level.
- The run options menu starts with the agent, which changes only before the first message. Each column is as wide as its longest name, except a model column that can be searched, which keeps one width while the search filters it. Models are listed under their provider, and from ten models on, typing in the menu searches them.
- The status line ends on the context's tokens, then the account's usage: a pie slice and the fullest limit of the last read of the harness's account, kept across sessions and restarts, or "Usage" before the first read. A click reads it again in a popup, which shows the last read's limits until the new one comes; a harness without `/usage` shows no pie slice.
- Send is the primary button and is disabled while the field is empty; Stop replaces it while the session works and the field is empty.
- Background tasks sit in a neutral sheet right on the field, under every other sheet, as long as one runs. One task is its own row; several are one line, "N tasks in background", folded until the user opens it, whose list scrolls inside the sheet. While the agent waits for an approval or an answer, the list and the tasks' steps start folded. A task's actions show on its row under the pointer or the focus, as small round buttons with no background until hovered; a subagent's Details in the transcript is the same button.
- Messages sent during a turn wait in an action sheet ("Sent to the agent") until the agent reads them; Edit and Interrupt (Esc) take them back into the field, with their images, before what the user typed.
- A first message after a change of run options that fails gets a danger action sheet: the message comes back in the field once, or, when the field holds a draft, the sheet shows it with Copy message and keeps the draft; the user picks another value or goes back to the previous one.
- Pasted text above the size limit, pasted or dropped images and attached files become one-character markers in the text (for the caret and Backspace), with a thumbnail, a tile or, for an attached file, a one-line chip above the text (its type's icon, its name, its size). Files dropped anywhere on the session's panel, or picked with the + button in the composer's footer (⌘U), join the draft. While files are dragged over the panel, a sheet with a dashed border docks above the composer and says what a drop attaches ("Drop to attach 1 image and 2 files"). Every image takes its own number in the session, in the order pasted. An image deleted from Storage keeps its place as an empty tile.
- Completion sheets (`/`, `@`, `#`) never take the focus out of the field. Enter picks and never sends while the sheet shows a list; with nothing listed, Enter sends the text as typed. The trigger character inside a word (an email address, `C#`) or a path opens nothing.
- A `/command` chosen at the start of the draft is drawn in the accent, once the word is exactly a listed name.
- When the session's worktree was deleted, a panel in place of the composer asks where the agent continues; the status line shows the old branch struck through.

### Transcript

- **A turn's work** sits under one faint line ("Worked for 1m 42s · 12 tool calls"), from the agent's first item to its last tool call or thinking. While the turn runs it is unfolded and shows only its last steps behind an "N earlier steps" line; once it ends and answered, it folds, so only the user's message and the answer stay in view. A turn that ends without an answer stays unfolded. What is folded survives a session switch, and unfolding or folding never moves the view.
- **A step** is one agent sentence with a faint summary of its calls, in the past tense once done and in the present tense while it runs. A tool call is one row with no chevron; its icon says what it does. A failed call says "failed" in red and nothing is said once it succeeds.
- **A to-do list** gives the turn its headings: each to-do stands on the turn's line with its mark (pending, in progress, completed, cancelled) above the steps made for it, which are smaller and closer than in a turn without a list. While the turn runs the to-do in progress is open and the others folded, and the turn's line adds the count ("1/5 to-dos"). To-dos checked off together stack above the steps they share. A list of more than 7 shows those around the current one and counts the others. A heading never moves when it is clicked, and what a new step moves slides once to its place. The calls that change the list never show, unless they failed. An ended turn that left to-dos undone keeps one line under it ("2 to-dos left 3/5"), which opens the list and can be closed. A subagent's list is a foldable card at the top of its task view.
- **Thinking** from a harness whose thoughts head steps (OpenCode, Antigravity) heads its own step, as the agent's sentence does: a brain icon, then on one line in the sentence's color the title its text opens on (a bold or heading line), or else its first sentence, which shimmers while it streams, and a chevron on hover and while open; unfolded, the rest of the text, smaller, starting where the title does, with no rule. Any other thinking (Claude) is a folded row among the step's calls, at their level: the dash, a brain icon that turns into a chevron on hover and while open, then its title or first sentence on one line in muted text, which shimmers while it streams; unfolded, the whole text, starting where that line does. Thinking is never in italics, and thinking with no text shows nothing.
- An approval leaves a trace only when denied ("Denied:") or left unanswered ("Not answered:").
- **A subagent's steps and a background task never show among the turns:** a subagent's steps show in the task view and under the call the turn waits for, background tasks in the tasks sheet above the composer. Stopping the agent stops its tasks, and asks first while a turn is running; with only background tasks left, Escape stops them without asking.
- **Code blocks** show at most a fixed number of lines, then say how many are cut; Copy still copies all. A folded disclosure's content is not in the page until unfolded.
- **A path in an agent's answer** opens its file beside the chat. Inline code naming a file, and a link whose text is its path, show as a chip on the line's baseline: the file's icon, then its name in the inline code box, with its lines (`a.ts:12-20`) and the full path in its tooltip. Two files of the same name in one answer show the parent folders that tell them apart (`ui/index.ts`). A selection copied with the mouse gives each path as the agent wrote it. Inline code naming a folder opens it, and a domain opens as a web link.
- **A tool row that names a file** shows it as the same chip, with its folder dimmed after the name, since a row lists files the agent read one after another. The row checks nothing, so the chip shows whether or not the file exists.
- **After a call of the harness's edit or write tool** (a shell command that writes a file shows nothing), the row shows its file as a chip with the counts, and an ended turn with such calls closes on a "Changed N files" card. A stopped or failed turn shows no card.
- **Compaction** is one faint line, not an error, even when it did not happen.

### Notification

A temporary message for what has no place on screen: a command run from a key that failed with its target hidden, a folder whose watch failed (once per folder while the session's tab stays open), or something a plugin tells the user. It stacks centred on the session's chat above the composer, the newest in front. The pointer or the focus on the stack holds every timer. A failure is announced to screen readers at once, the other kinds politely. F6 puts the focus on the stack and Escape closes the focused one.

Two things are announced through live regions with nothing drawn: the start of the agent's last message when a turn ends in the session on screen (never while it streams), and a session of the selected project asking for an approval, once per approval.

### Files, changes and review

- **The file icon theme's icons** (from the `file-icons` plugin) are the only icons drawn in their own colours. A changed file's name takes its git status colour (`--iv-git-*`); a folder takes the colour of the most pressing change inside it.
- **The tree** follows the disk and keeps its keys in the `tree` area as keybindings. A click or Enter on a file opens it in the files card and leaves the focus in the tree.
- **The code view** is editable, and a file outside the working folder opens read-only. A shown file follows the disk; with unsaved edits, a bar offers to reload or overwrite, and Save does nothing while it shows. A file git ignores is not followed. An edited file's tab shows a dot in place of its close button.
- **Changes** has two groups, Uncommitted (against HEAD) and Committed (since the merge base with a base branch: the pull request's target, else the default branch, or one the user picks under its heading); the badge counts each file once. In a working folder of several repositories, Committed is one group per repository with commits, each with that repository's branch, base and pull request, and a base picked there applies to that repository alone. Discard always asks first.
- **Review drafts** are comments on diff lines, kept per session, sent as one message with Send review, and shown as outdated when their lines are no longer in the diff.
- **Quick picks** (go to file, the palette) are one `QuickPick` centred in the window, about 620px wide and its top at about a sixth of the window's height, over a window dimmed with `--iv-backdrop` and a light blur. Its filters show as chips at the start of the field; Backspace in the empty field removes the last one and widens the search. ⌘K opens the palette with Sessions and the selected project (Sessions alone when no project is selected), ⇧⌘P on Commands, and `>` typed first sets Commands. It searches the sessions of every open project and the commands that can run at that moment; with no filter and nothing typed, it lists the three recent sessions then the commands, with the area that had the focus first. A typed query lists its best matches grouped by kind, Sessions then Commands. A session row shows its project's icon with the harness or status in the corner, the title, its `session.badge` contributions and its age; sessions with an open tab come first, and inactive sessions are dimmed as in the sidebar. Picking one of another project selects that project and opens its tab.

### Worktrees dialog

- "Worktrees" in Project actions, or "Show worktrees" in the palette, opens a dialog that lists the project's worktrees on the left and the detail of the row under the pointer or the focus on the right. The groups are Can go (checked at opening), Needs a decision (unchecked) and In use (cannot be checked). A worktree with submodules is in Needs a decision, and cannot be checked either.
- A row shows the branch, or the folder of a detached HEAD, one line of reason (what deleting it loses first, at full strength), its pull request's state icon and the age of its last activity. The check boxes are one Tab stop, and the arrows move between them.
- Refresh and the time of the last read sit on the title's line. The list shows at once and is read again when `origin` is fetched; when it cannot be, an `ErrorMessage` with Retry above the columns takes Refresh's place.
- The footer says what deleting the checked worktrees loses, so there is no second confirmation. When some are not deleted, the dialog stays open with them in a Not deleted group at the top, still checked, the short reason in red on the row and the full one, with git's own output, in the detail.

### Plugins and trust

- A project's plugin that is new or changed asks for trust in an attention action sheet above the composer, one plugin at a time; until it is trusted, ivin keeps running the version trusted before. "Trust all changes" is full trust for the project and is not offered for a plugin whose declared permissions changed. Changes that ran under full trust are shown as a neutral sheet that never blocks the composer.
- A window that started with plugins off says why once, in a strip that stays until dismissed; it is not a notification.

### Mini-apps

- The Mini-apps page is a tab, opened from Project actions and the palette ("Mini-apps"); "Open mini-app…" in the palette opens one directly. It shows a card per mini-app, the project's first, then the user's (`~/.ivin/apps/`): icon, name, two lines of description, and a footer with the state and how it displays. A failed card takes a danger outline and an Output button; one waiting for trust a dashed `--iv-attention-outline` border. A card opens its mini-app on a click; its ⋯ menu starts, stops, restarts, shows the output in a panel docked at the bottom of the page, and for a project's mini-app lists the project's sessions for edit mode.
- A mini-app's page looks like ivin by default: `ivin app create` draws it with `@ivin/kit`, and the `ivin-app` skill's `STYLE.md` carries this file's rules for it. A mini-app made with `--bare` has a style of its own.
- A mini-app opens in its own tab, titled with its name, with its state as the tab's icon. Its page shows in the tab when it runs; while it waits for trust, the tab shows the attention sheet in its place, listing what it may ask of ivin; when it failed, the error with Retry and its output.

### Settings page

The settings take the whole window and the sidebar becomes the list of sections: the App group, then the Plugins group (a plugin with settings adds a section with the icon its manifest names). A control applies its value at once and is disabled until `settings.json` has been read; a failed write shows an `ErrorMessage` with Retry and the control keeps the user's choice. A file ivin cannot read puts a danger block above the title and disables the controls until the file is valid. Nothing is deleted from Storage without the user asking.

A plugin's list setting shows one line per item, its fields joined by arrows. A click on a field turns its line into fields in place, without moving any text; Enter or Done saves the item and Escape drops the change. Items reorder by drag and by ⌥↑ ⌥↓, and an invalid regex shows its error under its line. A regex field with a `tryLabel` adds a field above the list that marks the first item matching the text typed in it.

An agent's environment variables are folded under its row: the title line, which alone is clickable, shows how many there are. Unfolded, it shows the warning about secrets and a table of names and values, edited in place as a list setting is. Folding keeps what is being typed.

### Onboarding

On a first launch the onboarding takes the place of the screen with no project, with a miniature of the window that follows the user's choices. Each step is a `SetupCheck` or settings written as the settings page writes them; the agent step lists every agent and offers the default one when two are installed, and Continue becomes "Continue without it" when a step's program is missing, or when no agent is installed.

## Pending designs

Decided but not built, because the data they need does not exist yet.

- **"Allow <rule> for this session":** a third approval option, waiting for an approval answer richer than allow or deny.
