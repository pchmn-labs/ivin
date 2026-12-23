import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { tabKey, TabRpcs, type ProjectTabs } from "@ivin/contracts/tab"
import { Effect, Layer } from "effect"
import { expect, test } from "vitest"
import { addTab } from "../modules/tab/usecases/add-tab.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { layerTabServices, tabHandlers } from "./handlers/tab.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"

const Rpcs = ProjectRpcs.merge(SessionRpcs, TabRpcs)
type Client = ClientOf<typeof Rpcs>
const { withServer } = testServerFor(
  Rpcs,
  Layer.mergeAll(projectHandlers, sessionHandlers, tabHandlers),
  layerTabServices,
)
const projectPath = "/a/first"
const page = { view: "notes/board", params: {} }

const openTabs = (client: Client, count: number) =>
  Effect.gen(function* () {
    yield* client["project.open"]({ path: projectPath })
    const ids: string[] = []
    for (let i = 0; i < count; i++) {
      const { id } = yield* client["session.create"]({ projectPath })
      yield* client["tab.open"]({ sessionId: id })
      ids.push(id)
    }
    return ids as [string, string, string]
  })

const groupWith = (client: Client, first: string, ...others: string[]) =>
  Effect.gen(function* () {
    const { groups } = yield* client["tab.createGroup"]({ projectPath, key: first, name: "Epic" })
    const groupId = groups.find(({ keys }) => keys.includes(first))!.id
    for (const key of others) yield* client["tab.setGroup"]({ projectPath, key, groupId })
    return groupId
  })

const barOf = ({ tabs, groups }: ProjectTabs) => ({
  keys: tabs.map(tabKey),
  groups: groups.map(({ keys }) => keys),
})

test("a group keeps its tabs side by side, a page's too, and its name, colour and fold after a restart", async () => {
  const db = newDatabase()
  const { ids, before } = await withServer(
    (client) =>
      Effect.gen(function* () {
        const ids = yield* openTabs(client, 3)
        yield* client["tab.openPage"]({ projectPath, page })
        const { tabs } = yield* client["tab.list"]({ projectPath })
        const groupId = yield* groupWith(client, ids[0], tabKey(tabs[3]!))
        yield* client["tab.changeGroup"]({
          projectPath,
          groupId,
          name: " Checkout ",
          color: "teal",
        })
        yield* client["tab.changeGroup"]({ projectPath, groupId, name: "  ", folded: true })
        return { ids, before: yield* client["tab.list"]({ projectPath }) }
      }),
    { db },
  )
  const after = await withServer((client) => client["tab.list"]({ projectPath }), { db })

  expect(before.tabs.map(({ kind }) => kind)).toEqual(["session", "page", "session", "session"])
  expect(before.groups).toMatchObject([{ name: "Checkout", color: "teal", folded: true }])
  expect(before.groups[0]?.keys[0]).toBe(ids[0])
  expect(after.tabs).toEqual(before.tabs)
  expect(after.groups).toEqual(before.groups)
})

test("a closed session goes back to its group, unless its last tab closed meanwhile", async () => {
  const { ids, back, gone, alone } = await withServer((client) =>
    Effect.gen(function* () {
      const ids = yield* openTabs(client, 3)
      yield* groupWith(client, ids[0], ids[1])
      yield* client["tab.close"]({ sessionId: ids[0] })
      const back = yield* client["tab.open"]({ sessionId: ids[0] })
      yield* client["tab.close"]({ sessionId: ids[0] })
      const gone = yield* client["tab.close"]({ sessionId: ids[1] })
      return { ids, back, gone, alone: yield* client["tab.open"]({ sessionId: ids[0] }) }
    }),
  )

  expect(barOf(back)).toEqual({ keys: [ids[1], ids[0], ids[2]], groups: [[ids[1], ids[0]]] })
  expect(gone.groups).toEqual([])
  expect(alone.groups).toEqual([])
})

test("a session taken out of the group it was reopened in does not go back to it", async () => {
  const { ids, bar } = await withServer((client) =>
    Effect.gen(function* () {
      const ids = yield* openTabs(client, 2)
      yield* groupWith(client, ids[0], ids[1])
      yield* client["tab.close"]({ sessionId: ids[1] })
      yield* client["tab.open"]({ sessionId: ids[1] })
      yield* client["tab.setGroup"]({ projectPath, key: ids[1], groupId: null })
      yield* client["tab.close"]({ sessionId: ids[1] })
      return { ids, bar: yield* client["tab.open"]({ sessionId: ids[1] }) }
    }),
  )

  expect(barOf(bar).groups).toEqual([[ids[0]]])
})

test("a tab opened in a group goes at its end; one opened after a tab of a group goes past the group", async () => {
  const { ids, inside, outside, bar } = await withServer((client) =>
    Effect.gen(function* () {
      const ids = yield* openTabs(client, 3)
      const groupId = yield* groupWith(client, ids[0], ids[1])
      const inside = (yield* client["session.create"]({ projectPath })).id
      const outside = (yield* client["session.create"]({ projectPath })).id
      yield* client["tab.open"]({ sessionId: inside, groupId })
      return {
        ids,
        inside,
        outside,
        bar: yield* client["tab.open"]({ sessionId: outside, after: ids[0] }),
      }
    }),
  )

  expect(barOf(bar)).toEqual({
    keys: [ids[0], ids[1], inside, outside, ids[2]],
    groups: [[ids[0], ids[1], inside]],
  })
})

const addChild = (client: Client, parentId: string) =>
  Effect.gen(function* () {
    const { id } = yield* client["session.create"]({ projectPath })
    yield* addTab(id, projectPath, {
      parentId,
      parentTitle: "Redesign",
      descendants: new Set([id]),
    })
    return yield* client["tab.list"]({ projectPath })
  })

test("a child gets a group with its parent, but none once the user has ungrouped the parent", async () => {
  const { grouped, ungrouped, takenOut } = await withServer((client) =>
    Effect.gen(function* () {
      const ids = yield* openTabs(client, 2)
      const grouped = yield* addChild(client, ids[0])
      yield* client["tab.ungroup"]({ projectPath, groupId: grouped.groups[0]!.id })
      const ungrouped = yield* addChild(client, ids[0])
      yield* groupWith(client, ids[0])
      yield* client["tab.setGroup"]({ projectPath, key: ids[0], groupId: null })
      return { grouped, ungrouped, takenOut: yield* addChild(client, ids[0]) }
    }),
  )

  expect(grouped.groups).toMatchObject([{ name: "Redesign" }])
  expect(grouped.groups[0]?.keys).toHaveLength(2)
  expect(ungrouped.groups).toEqual([])
  expect(takenOut.groups).toEqual([])
})
