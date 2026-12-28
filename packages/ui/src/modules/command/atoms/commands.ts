import { Atom } from "effect/reactivity"
import type { Command, CommandHandler } from "../rules/command.ts"
import { GO_TO_TAB_NUMBERS, goToTabCommand } from "../../tab/rules/tab-to-select.ts"

type Entry = readonly [id: string, title: string, options?: { readonly hideInPalette: true }]

const group = (name: string, entries: ReadonlyArray<Entry>): ReadonlyArray<Command> =>
  entries.map(([id, title, options]) => ({ id, title, pluginId: null, group: name, ...options }))

const hidden = { hideInPalette: true } as const

export const coreCommands: ReadonlyArray<Command> = [
  ...group("App", [
    ["palette.open", "Open the command palette", hidden],
    ["sidebar.toggle", "Toggle sidebar"],
    ["sidebar.showSessions", "Show sessions"],
    ["sidebar.focus", "Focus sidebar"],
    ["project.next", "Next project"],
    ["project.previous", "Previous project"],
    ["project.showWorktrees", "Show worktrees"],
    ["settings.open", "Open settings"],
    ["settings.close", "Close settings"],
    ["update.check", "Check for updates"],
    ["onboarding.show", "Show onboarding"],
    ["cli.installInShell", "Install the ivin command in your shell"],
  ]),
  ...group("Session", [
    ["session.goTo", "Go to session"],
    ["session.newChild", "New child session"],
    ["session.back", "Back to the previous session"],
    ["session.forward", "Forward to the next session"],
    ["session.interrupt", "Interrupt"],
    ["session.sendNow", "Send now"],
    ["todo.toggle", "Show or hide the to-dos"],
    ["session.archive", "Archive session"],
    ["session.showArchived", "Show archived sessions"],
    ["session.delete", "Delete session"],
  ]),
  ...group("Composer", [
    ["composer.send", "Send"],
    ["composer.focus", "Focus composer"],
    ["composer.attachFiles", "Attach files"],
    ["composer.previousMessage", "Put the previous sent message in the composer", hidden],
    ["composer.nextMessage", "Put the next sent message in the composer", hidden],
    ["composer.chooseModel", "Choose the model"],
    ["composer.chooseEffort", "Choose the effort"],
    ["composer.choosePermissionMode", "Choose the permission mode"],
  ]),
  ...group("Tabs", [
    ["tab.new", "New tab"],
    ["tab.close", "Close tab"],
    ["tab.next", "Next tab"],
    ["tab.previous", "Previous tab"],
    ...GO_TO_TAB_NUMBERS.map((n): Entry => [goToTabCommand(n), `Go to tab ${n}`]),
    ["tab.goToLast", "Go to last tab"],
    ["tab.moveLeft", "Move tab left"],
    ["tab.moveRight", "Move tab right"],
    ["tab.newGroup", "New group with the selected tabs"],
    ["tab.moveToGroup", "Move the selected tabs to group…"],
    ["tab.leaveGroup", "Remove the selected tabs from their group"],
    ["tab.showMenu", "Show the menu of the selected tabs", hidden],
    ["tab.endSelection", "End the selection of several tabs", hidden],
    ["tab.newInGroup", "New session in group"],
    ["tab.toggleGroup", "Fold or unfold group"],
    ["tab.renameGroup", "Rename group"],
    ["tab.ungroup", "Ungroup tabs"],
    ["tab.closeGroup", "Close group"],
    ["tab.closeFile", "Close file"],
    ["tab.toggleFullWidth", "Toggle full width"],
    ["tab.nextCardTab", "Next tab of the files card"],
    ["tab.previousCardTab", "Previous tab of the files card"],
    ["tab.focusCard", "Focus files card"],
    ["view.moveTo", "Move view to…"],
    ["view.toggleSideColumn", "Toggle side column"],
    ["view.closeWindow", "Close the view over the window"],
  ]),
  ...group("Files", [
    ["file.save", "Save file"],
    ["tree.focusPrevious", "Move up in the tree", hidden],
    ["tree.focusNext", "Move down in the tree", hidden],
    ["tree.collapseOrParent", "Close the folder, or go to its parent", hidden],
    ["tree.expandOrEnter", "Open the folder, or go into it", hidden],
    ["tree.focusFirst", "Go to the first row of the tree", hidden],
    ["tree.focusLast", "Go to the last row of the tree", hidden],
    ["tree.focusPageUp", "Move a page up in the tree", hidden],
    ["tree.focusPageDown", "Move a page down in the tree", hidden],
    ["tree.selectPrevious", "Extend the selection up", hidden],
    ["tree.selectNext", "Extend the selection down", hidden],
    ["tree.open", "Open the file, or open or close the folder", hidden],
  ]),
  ...group("Editor", [
    ["editor.toggleComment", "Comment or uncomment the line"],
    ["editor.toggleBlockComment", "Comment or uncomment the selection as a block"],
    ["editor.moveLineUp", "Move the line up"],
    ["editor.moveLineDown", "Move the line down"],
    ["editor.copyLineUp", "Copy the line up"],
    ["editor.copyLineDown", "Copy the line down"],
    ["editor.deleteLine", "Delete the line"],
    ["editor.selectNextOccurrence", "Select the next occurrence"],
    ["editor.selectAllOccurrences", "Select all occurrences"],
    ["editor.gotoLine", "Go to line…"],
    ["editor.find", "Find in the file"],
    ["editor.indentMore", "Indent the line"],
    ["editor.indentLess", "Outdent the line"],
    ["editor.showSignature", "Show the signature of the call"],
    ["editor.nextSignature", "Show the next signature of the call", hidden],
    ["editor.previousSignature", "Show the previous signature of the call", hidden],
  ]),
  ...group("Changes", [
    ["allChanges.comment", "Comment on the selected lines"],
    ["allChanges.sendReview", "Send review"],
    ["allChanges.nextFile", "Go to the next file's diff"],
    ["allChanges.previousFile", "Go to the previous file's diff"],
  ]),
]

export const commandsAtom = Atom.make<ReadonlyArray<Command>>(coreCommands).pipe(Atom.keepAlive)

export const commandHandlersAtom = Atom.make<ReadonlyArray<CommandHandler>>([]).pipe(Atom.keepAlive)

// The commands last run from the palette, most recent first; for the window only.
export const recentCommandsAtom = Atom.make<ReadonlyArray<string>>([]).pipe(Atom.keepAlive)
