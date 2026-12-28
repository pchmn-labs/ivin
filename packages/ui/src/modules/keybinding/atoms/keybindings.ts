import { KeybindingRpcs } from "@ivin/contracts/keybinding"
import { Effect, Stream } from "effect"
import { Atom, AsyncResult } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { commandsAtom } from "../../command/atoms/commands.ts"
import { commandRows } from "../rules/keybindings-section.ts"
import {
  type PlatformKeybinding,
  resolveKeybindings,
  unreadableKeys,
} from "../rules/resolve-keybindings.ts"
import { GO_TO_TAB_NUMBERS, goToTabCommand } from "../../tab/rules/tab-to-select.ts"

export interface DefaultKeybinding extends PlatformKeybinding {
  readonly pluginId: string | null
}

export const coreKeybindings: ReadonlyArray<DefaultKeybinding> = [
  { key: "mod+\\", command: "sidebar.toggle", when: null, pluginId: null },
  // Before the project keys: where mod is Ctrl both are ctrl+[, and the later binding wins.
  { key: "mod+[", command: "session.back", when: null, pluginId: null },
  { key: "mod+]", command: "session.forward", when: null, pluginId: null },
  { key: "mod+shift+1", command: "sidebar.focus", when: null, pluginId: null },
  { key: "mod+shift+2", command: "composer.focus", when: null, pluginId: null },
  { key: "mod+l", command: "composer.focus", when: null, pluginId: null },
  { key: "mod+shift+3", command: "tab.focusCard", when: null, pluginId: null },
  { key: "ctrl+mod+]", command: "project.next", when: null, pluginId: null },
  { key: "ctrl+mod+[", command: "project.previous", when: null, pluginId: null },
  { key: "escape", command: "session.interrupt", when: null, pluginId: null },
  // Its own area, tried before no area: ending a selection never stops the agent.
  { key: "escape", command: "tab.endSelection", when: "tabSelection", pluginId: null },
  // Elsewhere the system opens the menu of the focused tab with it.
  { key: "shift+f10", command: "tab.showMenu", when: null, pluginId: null, mac: true },
  { key: "enter", command: "composer.send", when: "composer", pluginId: null },
  { key: "mod+alt+enter", command: "session.sendNow", when: "composer", pluginId: null },
  { key: "mod+u", command: "composer.attachFiles", when: "composer", pluginId: null },
  { key: "arrowup", command: "composer.previousMessage", when: "composer", pluginId: null },
  { key: "arrowdown", command: "composer.nextMessage", when: "composer", pluginId: null },
  { key: "mod+shift+l", command: "todo.toggle", when: null, pluginId: null },
  { key: "mod+shift+backspace", command: "session.archive", when: null, pluginId: null },
  { key: "mod+shift+a", command: "session.showArchived", when: null, pluginId: null },
  { key: "mod+backspace", command: "session.delete", when: "archivedSessions", pluginId: null },
  { key: "mod+t", command: "tab.new", when: null, pluginId: null },
  { key: "mod+w", command: "tab.close", when: null, pluginId: null },
  { key: "ctrl+tab", command: "tab.next", when: null, pluginId: null },
  { key: "mod+alt+arrowright", command: "tab.next", when: null, pluginId: null },
  { key: "ctrl+shift+tab", command: "tab.previous", when: null, pluginId: null },
  { key: "mod+alt+arrowleft", command: "tab.previous", when: null, pluginId: null },
  ...GO_TO_TAB_NUMBERS.map((n) => ({
    key: `mod+${n}`,
    command: goToTabCommand(n),
    when: null,
    pluginId: null,
  })),
  { key: "mod+9", command: "tab.goToLast", when: null, pluginId: null },
  // After mod+1: where mod is Ctrl, ctrl+1 keeps showing Sessions.
  { key: "ctrl+1", command: "sidebar.showSessions", when: null, pluginId: null },
  { key: "ctrl+shift+pageup", command: "tab.moveLeft", when: null, pluginId: null },
  { key: "ctrl+shift+pagedown", command: "tab.moveRight", when: null, pluginId: null },
  { key: "mod+shift+w", command: "tab.closeFile", when: null, pluginId: null },
  { key: "mod+s", command: "file.save", when: null, pluginId: null },
  { key: "mod+shift+enter", command: "tab.toggleFullWidth", when: null, pluginId: null },
  // Elsewhere ctrl+mod is Ctrl, and Ctrl+arrows move the caret by word.
  { key: "ctrl+mod+arrowright", command: "tab.nextCardTab", when: null, pluginId: null, mac: true },
  {
    key: "ctrl+mod+arrowleft",
    command: "tab.previousCardTab",
    when: null,
    pluginId: null,
    mac: true,
  },
  { key: "ctrl+pagedown", command: "tab.nextCardTab", when: null, pluginId: null, mac: false },
  { key: "ctrl+pageup", command: "tab.previousCardTab", when: null, pluginId: null, mac: false },
  { key: "mod+shift+o", command: "view.moveTo", when: null, pluginId: null },
  { key: "mod+alt+b", command: "view.toggleSideColumn", when: null, pluginId: null },
  { key: "mod+shift+m", command: "composer.chooseModel", when: "composer", pluginId: null },
  { key: "mod+shift+e", command: "composer.chooseEffort", when: "composer", pluginId: null },
  { key: "mod+alt+p", command: "composer.choosePermissionMode", when: "composer", pluginId: null },
  { key: "mod+shift+p", command: "palette.open", when: null, pluginId: null },
  { key: "mod+k", command: "session.goTo", when: null, pluginId: null },
  { key: "mod+,", command: "settings.open", when: null, pluginId: null },
  { key: "escape", command: "settings.close", when: "settings", pluginId: null },
  { key: "escape", command: "view.closeWindow", when: "windowView", pluginId: null },
  { key: "mod+/", command: "allChanges.comment", when: "allChanges", pluginId: null },
  { key: "mod+alt+enter", command: "allChanges.sendReview", when: "allChanges", pluginId: null },
  { key: "alt+arrowdown", command: "allChanges.nextFile", when: "allChanges", pluginId: null },
  { key: "alt+arrowup", command: "allChanges.previousFile", when: "allChanges", pluginId: null },
  ...(
    [
      ["mod+/", "editor.toggleComment"],
      // A French Mac keyboard reports ⇧⌘: as ":".
      ["mod+:", "editor.toggleComment"],
      ["shift+alt+a", "editor.toggleBlockComment"],
      ["alt+arrowup", "editor.moveLineUp"],
      ["alt+arrowdown", "editor.moveLineDown"],
      ["shift+alt+arrowup", "editor.copyLineUp"],
      ["shift+alt+arrowdown", "editor.copyLineDown"],
      ["mod+shift+k", "editor.deleteLine"],
      ["mod+d", "editor.selectNextOccurrence"],
      ["mod+shift+l", "editor.selectAllOccurrences"],
      ["ctrl+g", "editor.gotoLine"],
      ["mod+alt+g", "editor.gotoLine"],
      ["mod+f", "editor.find"],
      ["mod+]", "editor.indentMore"],
      ["mod+[", "editor.indentLess"],
    ] as const
  ).map(([key, command]) => ({ key, command, when: "editor", pluginId: null })),
  { key: "ctrl+shift+space", command: "editor.showSignature", when: "editor", pluginId: null },
  { key: "arrowdown", command: "editor.nextSignature", when: "editor", pluginId: null },
  { key: "arrowup", command: "editor.previousSignature", when: "editor", pluginId: null },
  ...(
    [
      ["arrowup", "tree.focusPrevious"],
      ["arrowdown", "tree.focusNext"],
      ["arrowleft", "tree.collapseOrParent"],
      ["arrowright", "tree.expandOrEnter"],
      ["home", "tree.focusFirst"],
      ["end", "tree.focusLast"],
      ["pageup", "tree.focusPageUp"],
      ["pagedown", "tree.focusPageDown"],
      ["shift+arrowup", "tree.selectPrevious"],
      ["shift+arrowdown", "tree.selectNext"],
      ["enter", "tree.open"],
      ["space", "tree.open"],
    ] as const
  ).map(([key, command]) => ({ key, command, when: "tree", pluginId: null })),
]

export const defaultKeybindingsAtom = Atom.make<ReadonlyArray<DefaultKeybinding>>(
  coreKeybindings,
).pipe(Atom.keepAlive)

export const userKeybindingsAtom = serverRuntime
  .atom(
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(KeybindingRpcs)
        return client["keybinding.watch"]()
      }),
    ),
  )
  .pipe(Atom.keepAlive)

export const userKeybindingsValueAtom = Atom.readable((get) => {
  const result = get(userKeybindingsAtom)
  return AsyncResult.isSuccess(result) ? result.value : { keybindings: [], problem: null }
})

export const userKeybindingsLoadedAtom = Atom.readable((get) =>
  AsyncResult.isSuccess(get(userKeybindingsAtom)),
)

export const keybindingsFileProblemAtom = Atom.readable(
  (get) => get(userKeybindingsValueAtom).problem,
)

export const unreadableKeysAtom = Atom.readable((get) =>
  unreadableKeys(get(userKeybindingsValueAtom).keybindings),
)

export const keybindingsOf = Atom.family((mac: boolean) =>
  Atom.readable((get) => {
    const { keybindings, conflicts } = resolveKeybindings({
      defaults: get(defaultKeybindingsAtom),
      user: get(userKeybindingsValueAtom).keybindings,
      platform: { mac },
    })
    for (const conflict of conflicts) console.warn("keybinding replaces a default one", conflict)
    return keybindings
  }),
)

export const commandRowsOf = Atom.family((mac: boolean) =>
  Atom.readable((get) =>
    commandRows({
      commands: get(commandsAtom),
      defaults: get(defaultKeybindingsAtom),
      user: get(userKeybindingsValueAtom).keybindings,
      platform: { mac },
    }),
  ),
)
