import { Effect } from "effect"
import { expect, test, vi } from "vitest"
import { withPluginServer } from "./plugin-ctx-server.ts"
import { packageJson, tempDir, writePlugin } from "./plugin-test-server.ts"
import { until } from "./test-waits.ts"

// Starts the plugin host and compiles with Rolldown.
vi.setConfig({ testTimeout: 60_000 })

test("a view a server half opens goes to the side column by default, beside the chat once the user's setting says so, and stays where an equal one is", async () => {
  const home = tempDir("home")
  writePlugin(home, "cards", {
    "package.json": packageJson({
      id: "cards",
      server: "src/server.ts",
      ui: "src/ui.ts",
      views: {
        deck: {
          title: "Deck",
          icon: "file",
          placements: ["side", "subView"],
          defaultPlacement: "side",
        },
      },
    }),
    "src/ui.ts": "export const activate = () => {}",
    "src/server.ts": `export const activate = (ctx) =>
      ctx.methods.register("open", {}, ({ sessionId, id }) => ctx.views.open(sessionId, "cards/deck", { id }).then(() => null))`,
  })
  const deck = (id: number) => ({ view: "cards/deck", params: { id } })

  const { column, beside } = await withPluginServer(home, (client) =>
    Effect.gen(function* () {
      yield* until(client["plugin.methods"]({}), (methods) =>
        methods.some(({ method }) => method === "cards.open"),
      )
      yield* client["project.open"]({ path: "/p" })
      const { id: sessionId } = yield* client["session.create"]({ projectPath: "/p" })
      const open = (id: number) =>
        client["plugin.run"]({ method: "cards.open", args: { sessionId, id } })
      yield* open(1)
      yield* client["setting.set"]({ path: "cards.deck.placement", value: "subView" })
      yield* open(2)
      yield* open(1)
      return {
        column: yield* client["tab.getSideColumn"]({ sessionId }),
        beside: yield* client["tab.listSubViews"]({ sessionId }),
      }
    }),
  )

  expect(column.views).toEqual([{ view: deck(1), folded: false }])
  expect(beside.subViews).toEqual([deck(2)])
})
