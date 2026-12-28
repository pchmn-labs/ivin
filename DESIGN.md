# Design System: ivin

The design the UI follows. Values (colours, sizes, radii, durations) live in `packages/kit/src/theme/tokens.css` and in each component's CSS; this file holds the rules and the reasons that code does not say. How code is written for the UI: `docs/conventions/ui.md`.

## Overview

**Creative North Star: "The Quiet Workbench"**

ivin uses the layout every agent app ships: a project and session column, a tab bar, a transcript, a composer. It is finished to the level of Linear, Zed and Raycast, with fewer facts per row than Linear. The look is calm and flat by default, built for a window that stays open all day; the `window.surface` setting can give it a slight relief. In forest, the default theme, neutrals are tinted from the app icon's forest greens and yew green is the one accent. Amber appears only when the user is needed, and the icon's red cursor only when something failed.

The design does without dense dashboards, IDE chrome and decoration.

- **Tokens carry everything.** Every colour, size, radius and duration is a `--iv-` custom property, so a theme changes the app by overriding variables. The window follows `prefers-color-scheme`, which the `window.colorScheme` setting keeps on the system appearance or forces to light or dark, and takes in each the theme that `window.darkTheme` or `window.lightTheme` names. The built-in themes are forest, the default, whose values are those of `tokens.css`, Graphite, Gruvbox, Catppuccin, Ayu and Terracotta; the user adds their own as files that set colours only. `data-theme` forces forest, in dark or in light, for captures. This file names forest's colours; another theme's accent, attention and danger colours have the same jobs. Reasons: [ADR-0002](docs/adr/0002-design-system-on-base-ui-and-css-custom-properties.md), [ADR-0052](docs/adr/0052-a-theme-is-a-json-file-of-colours-and-two-settings-choose-the-dark-and-the-light-one.md).
- **Plugins get the same components as the app.** Only through `@ivin/plugin-api`; a plugin imports no UI library and no icon set.
- **Flat or slight relief, tinted neutrals.** Depth comes from the ground tones (`--iv-bg-window`, `--iv-bg-subtle`, `--iv-bg`, `--iv-bg-card`, `--iv-bg-raised`) and hairlines; in Relief, also from the `--iv-depth-*` shadows. Reasons: [ADR-0046](docs/adr/0046-flat-and-relief-are-a-setting-whose-tokens-every-control-and-surface-always-uses.md).
- **One accent, three signals,** each with a single job: amber for "the user must approve or fix something", blue for "the agent asks a question", red for "something failed".
- **Native type.** System UI type with mono for code, commands and paths.
- **Transcript rows are cheap.** Every loaded row is in the page and the browser draws only those near the view, so a row's look stays a block, text, a disclosure, a code block or an agent's drawing, whose frame is loaded only near the view. Inside its frame a drawing follows none of the rules below: the agent chooses its look, and gets the theme's colours as CSS variables.

## Colors

Forest's palette is green-tinted neutrals, one yew-green accent (`--iv-accent`), an amber signal (`--iv-attention`), a blue signal (`--iv-question`, the blue project hue), a cursor-red signal (`--iv-danger`), six project hues (`--iv-project-hue-0` to `-5`) and the harness marks' brand colours. Each colour has a light counterpart in `tokens.css`. In every other built-in theme, text has a contrast of at least 4.5 on the plain grounds; a few of forest's colours are under it. Code on a diff's tinted lines is under it in every theme.

- **Prose** (`--iv-text-prose`) is the transcript's text colour: slightly dimmer than `--iv-text` in dark, to soften long text; image chips and a Markdown table's first column keep `--iv-text`.
- **Raised ground** (`--iv-bg-raised`) is for controls, the composer, sheets, menus, tooltips and dialogs. A Markdown table body, the "Changed N files" card and the `/usage` card take half of it, because a full raised ground reads as the user's bubble (`--iv-bubble`).
- **Project hues** identify projects, mini-apps and tab groups, and nothing else, except the blue one, which also marks a question. A project's creature or letter takes one, chosen from its name unless the user picked another. A mini-app's tile takes the hue its `app.json` names as `accent`, else one chosen from its folder. Each hue has a `-hover` and a `-contrast` variant, for a mini-app page that takes it as its accent; that page's tinted neutrals take the hue too ([ADR-0040](docs/adr/0040-a-mini-apps-accent-tints-its-whole-page.md)). A tab group takes any hue but the yellow one, too close to the amber that asks for the user, and only softened: a tint under its name and a line along its tabs, so the selected tab stands out more than the group.
- **Git status hues** (`--iv-git-*`) and syntax hues (`--iv-syntax-*`) are drawn from the project hues; a pull request's icon takes its colour from the state alone (open, draft, merged, closed), and a failed check shows in the corner dot, never in the icon.
- **Harness marks** keep their harness's brand colour in every theme. OpenCode's mark, black or white in its brand, takes the text colour. A harness with no mark shows the neutral agent mark.

### Named Rules

**The One Accent Rule.** Yew green marks focus, selection, the primary action, "working" and an unseen session's check (`--iv-status-done`). It never decorates. The rule holds per page: a mini-app's page whose `app.json` names an `accent` has that project hue as its one accent, in place of yew green, and its neutrals are tinted from that hue instead of the forest greens. Inside the transcript, a running turn's ring takes the faint text colour of its line.

**The Amber Asks, Blue Questions, Red Fails Rule.** Amber marks only what needs the user (an approval, trust, an outdated draft); blue marks only a question of the agent (its sheet, the row and the mark of the session that waits for the answer); cursor red marks only what went wrong (error, failure, a destructive item). A status colour goes through `--iv-status-working`, `--iv-status-waiting`, `--iv-status-asking`, `--iv-status-idle`, `--iv-status-done` or `--iv-status-failed`, never a raw colour. A sign that stands for several waiting sessions is amber when one of them waits for an approval, blue when they all wait for an answer. An approval is not a fault, so it never takes red. The context ring and the context's tokens stay muted at every share. A limit of the account's usage is the one exception, since a full limit stops the agent: its meter and its share on the status line turn amber from 60 % and red from 80 %.

**The Token-Only Rule.** No colour, font or size outside the `--iv-` tokens. A derived tint is a `color-mix()` on a token. The only literal colours are a harness mark's brand colour and a file icon theme's icons.

**The Dashed Signal Rule.** A dashed line in `--iv-attention-outline` or `--iv-question-outline` means "the user must answer": a waiting session row, the approval sheet, a plugin waiting for trust and a missing `SetupCheck` in amber, the question sheet and its session's row in blue. Nowhere else. A solid red line means an error, not a question.

## Typography

System UI font for body copy and `ui-monospace` for mono. Text keeps macOS's default rendering: no `font-smoothing` override, which would thin the strokes. Mono marks anything the user could type or paste: code, commands, file paths, the command an approval asks about.

Weights are 400, 500 and 600 only. Times, counts and costs use tabular figures.

### Named Rules

**The Native Type Rule.** Body copy is the app's body size. Hierarchy comes from weight and muted tones, not size jumps. The largest size appears only inside Markdown and on the onboarding's step titles. The transcript is the one place set larger, for long answers; its tokens are scoped to it, so the same `Markdown` and `CodeBlock` keep the smaller sizes elsewhere.

**The Fade Rule.** A single line of text too long for its place is cut with a fade, not an ellipsis, and text that fits does not fade. A path is cut at its start, so it keeps the folder it ends in. Text clamped to several lines ends with an ellipsis. A label cut this way shows in full in a tooltip, except in a row of the Changes list: a hover widens the row past the sidebar, with its counts and its Discard button at the new end.

## Layout

The window is a sidebar and a main area. The `window.layout` setting lays them out in **Floating cards** (the sidebar and the top row sit on `--iv-bg-card`; only what fills the main area floats, the chat and the files card each as their own card on `--iv-bg`, with a hairline, and no shadow unless Surfaces is Relief; the selected tab takes the card's hairline, and its ground in light; in dark a slightly lighter fill (`--iv-tab-selected-bg`), so the selected tab stands out) or **One plane**, the default (nothing floats; the sidebar is a column on its own ground and meets the main area at a hairline). The sidebar's top row and the tab bar share one height in both, and in One plane one hairline. Everything else works the same in both layouts.

- **The top row.** Over the sidebar: the traffic lights and the sidebar toggle. Back and Forward sit at the sidebar row's right end in One plane, where a hairline closes that row, and lead the tabs in Floating cards, where nothing marks the sidebar's edge on the ground (the `window.historyButtons` setting hides them; ⌘[ and ⌘] still work). Over the main area: the tabs, whose **+** starts a session. With the sidebar hidden, the main area's top row starts with the toggle, Back and Forward, Go to session and the project select, whose menu then also holds the project's actions.
- **Tab groups.** In the tab bar, a group is its name on a tint of its hue, then its tabs over a line of that hue; in the Sessions list, a heading with a chevron, then its rows beside the line. Unfolded, the heading has a neutral ground weaker than a hover, so it does not look selected; folded, it takes the selection's fill when the group holds the selected session. A click on the name folds it, with no chevron in the tab bar, where the tabs unfold sideways. Folded, it keeps its sessions' marks, so one that waits or failed still shows: all of them in the tab bar, where each opens its tab, and the first four in the list. Going to a session never unfolds its group.
- **Several tabs selected.** Shift + click takes the tabs from the shown one to the one clicked, ⌘ + click adds or removes one, Escape ends it. The others take the shown tab's ground in the tab bar, as in Chrome, where only the shown one keeps its close button (and its hairline in Floating cards); in the Sessions list they look like the selected row. A right click on one of them opens a menu that acts on all and says how many; a row's ⋯ button keeps to its own session.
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
- **The side column.** At the right of the files card, or of the chat when no file is open, on the chat's ground in both layouts. Its views are stacked and share its height, each under a heading as tall as the files card's row of tabs: a chevron, the view's icon and title, and a menu (Move to, Close, Hide side column). A click on the heading folds the view to it. In full width, the files card covers the chat and the column stays. When the window cannot hold the minimum widths of the chat, the files card and the column, the column goes first, and comes back with the room; asked for meanwhile, it says why it does not show. It is not drawn without a view.
- **The agent on a web page.** From the agent's first call on a page until its turn ends, a 2px accent line slides along the address bar's bottom edge and the address bar shows a robot and "Agent" in place of the address, with the action beside it until about 1.2s after each call. A call made while no turn runs, by a background task, shows them for that call and 1.2s after. A click, typing or a key press on an element first moves the agent's cursor there (a wide arrow with rounded corners in `--iv-agent-cursor` with a white edge, so it reads on any site) in the time the setting `webPages.agentCursorMs` gives (500ms by default), from where it last landed, with a tooltip-style label; the input goes to the page once the cursor has landed. A click, or typing as it enters the field, sends one small ripple (28px) out from the cursor's tip; a key press shows none. A screenshot shows a "Screenshot sent to the agent" card at the page's bottom right, after the capture. With reduced motion nothing slides or glides and the action does not wait; with the setting at 0 the cursor jumps and the action does not wait either. A page off screen is never brought forward: its tab's icon turns into an accent robot instead (`ViewLive.activity`).
- **A part of the window that fails while drawing** keeps its shape: its area shows an `ErrorMessage` with Retry in place of its tabs, over a skeleton. The sidebar stays usable when the main area fails. The raw error goes to `ivin logs`, never on screen.
- **Resize handles** (sidebar, files card, side column, sheets) work by drag and by arrow keys once focused, and a double-click returns to the default. The size is kept between launches.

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
| sees at a glance what else goes on beside the session (its background tasks, its parent and child sessions), and opens it | `LineSheet` on the composer, unfolding to `LineSheetRow`s | `ActionSheet`, whose title row and padding take the room of an answer to give |
| confirms an action that cannot be undone, or fills a short form before one | `Dialog` | `ActionSheet`, which only carries what the composer waits on: an approval, the agent's questions, a failed relaunch, a first message that was not sent, or what a child session's first message will say to its agent |
| reads more of a cut label, a command or a path | `Tooltip` | a tooltip holding a button or a link |
| checks several rows of a list, for one action on all of them (the Worktrees dialog) | `Checkbox` on each row | `ChoiceList`, which answers a question |
| turns one option on or off for the message about to be sent | `Checkbox` with its label, in the `ActionSheet` on the composer | `Switch`, which changes a setting at once |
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
- **Menus** (`Menu` and `ContextMenu`) name each action in words alone, with no icon: in a menu of Close variants, icons only repeat the words. An item that stands for a thing, such as a project, leads with that thing's mark; an item without one starts at the left edge, with no empty slot. A menu is as tall as its items and scrolls only when the window leaves no room. A list of more than ten rows gets a search field, focused on open. A composer menu opens above its button; with too little room its list shrinks, it never opens below.
- **Dialogs** are never taller than the window: the body scrolls and the actions stay in view. A dialog that confirms something destructive focuses Cancel first, and its primary action names what is lost ("Stop and archive", "Close without saving").
- **Key hints** are `KeyHints` everywhere a surface lists keys: an arrow or Enter is an icon, never a Unicode character, and its accessible name says the key; its action is one capitalised word.
- **Tooltips** open after a delay; while one is open, the next opens at once.
- **Motion.** Menus, tooltips and dialogs fade and scale in on `--iv-ease-out`; sheets slide in over `--iv-duration-base`. Reduced motion removes every movement, except the loader spinner and the session mark's Working spinner, which keep spinning so a waiting screen never looks stuck.
- **Failures and empty states.** Every list that can fail shows an `ErrorMessage` with Retry in place of the list, or above a list that already has rows ("may be out of date"). A list that is empty or cut says why, in plain words, through `EmptyMessage`. A failed action shows its message under the thing it acted on, with Retry when a second try can work.
- **Unsaved edits and running agents.** Anything that would stop a running agent or drop unsaved edits (close, archive, delete, close project, discard) asks first in a `Dialog` that lists what is lost.

## Screen designs

Read only the file for the area you are changing:

- [Chat](docs/design/chat.md): session mark and status, message bubble and blocks, composer, transcript, notifications
- [Workspace](docs/design/workspace.md): files, changes, review drafts, quick picks, Worktrees dialog
- [Extensions](docs/design/extensions.md): plugins and trust, mini-apps
- [Settings and onboarding](docs/design/settings-and-onboarding.md): settings page, onboarding

## Pending designs

Decided but not built, because the data they need does not exist yet.

- **"Allow <rule> for this session":** a third approval option, waiting for an approval answer richer than allow or deny.
