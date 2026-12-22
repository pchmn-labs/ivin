import { KeybindingRpcs } from "@ivin/contracts/keybinding"
import { Effect, Stream } from "effect"
import { expect, test } from "vitest"
import { keybindingHandlers } from "./handlers/keybinding.ts"
import { testBaseServerFor } from "./test-server-base.ts"

const { withServer } = testBaseServerFor(KeybindingRpcs, keybindingHandlers)

const watchWhileFileIs = (texts: ReadonlyArray<string | null>) =>
  withServer(
    (client) => client["keybinding.watch"]().pipe(Stream.take(texts.length), Stream.runCollect),
    { keybindings: texts },
  )

const toggleOnB = { key: "mod+b", command: "sidebar.toggle", when: null }

test("keybinding.watch sends the user's keybindings, and keeps them while the file is invalid", async () => {
  const states = await watchWhileFileIs([
    null,
    `[{ "key": "mod+b", "command": "sidebar.toggle" }]`,
    "[{",
    "[]",
  ])

  expect(states).toEqual([
    { keybindings: [], problem: null },
    { keybindings: [toggleOnB], problem: null },
    { keybindings: [toggleOnB], problem: { reason: "notJson", entry: null } },
    { keybindings: [], problem: null },
  ])
})

test("keybinding.edit writes the edits to the file, and the watch sends the result", async () => {
  const states = await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["keybinding.edit"]({
          edits: [{ _tag: "replace", keybinding: toggleOnB, with: { ...toggleOnB, key: "mod+j" } }],
        })
        return yield* client["keybinding.watch"]().pipe(Stream.take(1), Stream.runCollect)
      }),
    { keybindings: [`[{ "key": "mod+b", "command": "sidebar.toggle" }]`] },
  )

  expect(states).toEqual([{ keybindings: [{ ...toggleOnB, key: "mod+j" }], problem: null }])
})

test("keybinding.edit refuses a file the app cannot read, and leaves it as it is", async () => {
  const result = await withServer(
    (client) =>
      Effect.gen(function* () {
        const error = yield* client["keybinding.edit"]({
          edits: [{ _tag: "add", keybinding: toggleOnB }],
        }).pipe(Effect.flip)
        const [state] = yield* client["keybinding.watch"]().pipe(Stream.take(1), Stream.runCollect)
        return { error, state }
      }),
    { keybindings: ["[{"] },
  )

  expect(result.error).toMatchObject({
    _tag: "KeybindingsFileInvalid",
    path: "/home/.ivin/keybindings.json",
    reason: "notJson",
  })
  expect(result.state?.problem).toEqual({ reason: "notJson", entry: null })
})
