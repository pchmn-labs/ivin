import { Effect, PubSub, Stream } from "effect"
import {
  KeybindingRpcs,
  KeybindingsFileInvalid,
  type Keybinding,
  type KeybindingEdit,
  type UserKeybindings,
} from "@ivin/contracts/keybinding"

export const fakeKeybindingSlice = () => {
  let current: UserKeybindings = { keybindings: [], problem: null }
  const keybindingChanges = Effect.runSync(PubSub.unbounded<UserKeybindings>())
  const handlers = KeybindingRpcs.of({
    "keybinding.edit": ({ edits }: { edits: ReadonlyArray<KeybindingEdit> }) =>
      current.problem !== null
        ? Effect.fail(
            new KeybindingsFileInvalid({
              path: "~/.ivin/keybindings.json",
              ...current.problem,
            }),
          )
        : Effect.sync(() => {
            const same = (a: Keybinding, b: Keybinding) =>
              a.key === b.key && a.command === b.command && a.when === b.when
            const keybindings = edits.reduce<ReadonlyArray<Keybinding>>((list, edit) => {
              switch (edit._tag) {
                case "add":
                  return [...list, edit.keybinding]
                case "remove": {
                  const index = list.findIndex((entry) => same(entry, edit.keybinding))
                  return index === -1 ? list : list.toSpliced(index, 1)
                }
                case "replace": {
                  const index = list.findIndex((entry) => same(entry, edit.keybinding))
                  return index === -1 ? [...list, edit.with] : list.with(index, edit.with)
                }
                case "reset":
                  return list.filter(
                    ({ command }) => command !== edit.command && command !== `-${edit.command}`,
                  )
              }
            }, current.keybindings)
            current = { keybindings, problem: null }
            Effect.runSync(PubSub.publish(keybindingChanges, current))
          }),
    "keybinding.watch": () =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(keybindingChanges), (subscription) =>
          Stream.make(current).pipe(Stream.concat(Stream.fromSubscription(subscription))),
        ),
      ),
  })
  return {
    group: KeybindingRpcs,
    handlers,
    get current() {
      return current
    },
    controls: {
      // Streams the user's keybindings to `keybinding.watch`, as after a change to the file.
      setUserKeybindings: (next: UserKeybindings) => {
        current = next
        Effect.runSync(PubSub.publish(keybindingChanges, next))
      },
    },
  }
}
