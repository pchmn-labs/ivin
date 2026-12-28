import { expect, test } from "vitest"
import { readManifest } from "./manifest.ts"

const manifest = (ivin: unknown) => JSON.stringify({ name: "x", ivin })

test("a manifest with an id and a UI entry is valid, and its name defaults to its id", () => {
  expect(readManifest(manifest({ id: "hello-world", ui: "src/ui.tsx" }))).toEqual({
    kind: "valid",
    manifest: {
      id: "hello-world",
      name: "hello-world",
      description: null,
      ui: "src/ui.tsx",
      server: null,
      permissions: { harness: [], exec: [], fetch: [], sessions: [], methods: [] },
      protectedMethods: {},
      settings: [],
      views: [],
      settingsSection: null,
      icon: null,
      slots: [],
      style: null,
      agentInstructions: null,
    },
  })
})

test("a manifest's description is ivin.description, else package.json's description", () => {
  const read = (json: object) => readManifest(JSON.stringify(json))
  expect(
    read({ description: "Top", ivin: { id: "x", ui: "a.tsx", description: "Own" } }),
  ).toMatchObject({ kind: "valid", manifest: { description: "Own" } })
  expect(read({ description: "Top", ivin: { id: "x", ui: "a.tsx" } })).toMatchObject({
    kind: "valid",
    manifest: { description: "Top" },
  })
  expect(
    read({ description: "Top", ivin: { id: "x", ui: "a.tsx", description: " " } }),
  ).toMatchObject({ kind: "valid", manifest: { description: "Top" } })
  expect(read({ ivin: { id: "x", ui: "a.tsx", description: 3 } })).toMatchObject({
    kind: "invalid",
    reason: expect.stringContaining("ivin.description"),
  })
  expect(read({ description: ["a"], ivin: { id: "x", ui: "a.tsx" } })).toMatchObject({
    kind: "invalid",
    reason: expect.stringContaining("description in package.json"),
  })
})

test("a manifest's instructions for agents have 500 characters at most, all visible", () => {
  const read = (agentInstructions: unknown) =>
    readManifest(manifest({ id: "x", server: "a.ts", agentInstructions }))
  const longest = "x".repeat(500)
  expect(read(longest)).toMatchObject({ manifest: { agentInstructions: longest } })
  expect(read("  ")).toMatchObject({ manifest: { agentInstructions: null } })
  expect(read(`${longest}x`)).toMatchObject({
    kind: "invalid",
    reason: expect.stringMatching(/ivin\.agentInstructions.*501.*500/),
  })
  expect(read("Use it.\nThen\tstop.")).toMatchObject({ kind: "valid" })
  for (const hidden of ["\u{E0041}", "\u202E", "\u200B", "\uFE01"]) {
    expect(read(`Use it.${hidden}`)).toMatchObject({
      kind: "invalid",
      reason: expect.stringContaining("invisible character"),
    })
  }
  expect(read(["Use it."])).toMatchObject({
    kind: "invalid",
    reason: expect.stringContaining("ivin.agentInstructions"),
  })
})

test("a manifest declares slots named after its id, and a stylesheet", () => {
  expect(
    readManifest(
      manifest({ id: "test", ui: "src/ui.tsx", slots: ["test.row-end"], style: "src/style.css" }),
    ),
  ).toMatchObject({ kind: "valid", manifest: { slots: ["test.row-end"], style: "src/style.css" } })
})

test("a manifest may name the section of the settings page that shows its settings", () => {
  expect(
    readManifest(manifest({ id: "x", ui: "src/ui.tsx", settingsSection: "files" })),
  ).toMatchObject({ kind: "valid", manifest: { settingsSection: "files" } })
  expect(readManifest(manifest({ id: "x", ui: "src/ui.tsx", settingsSection: 3 }))).toMatchObject({
    kind: "invalid",
    reason: expect.stringContaining("ivin.settingsSection"),
  })
})

test("a manifest may name the icon of its entry on the settings page", () => {
  expect(readManifest(manifest({ id: "x", ui: "src/ui.tsx", icon: "globe" }))).toMatchObject({
    kind: "valid",
    manifest: { icon: "globe" },
  })
  expect(readManifest(manifest({ id: "x", ui: "src/ui.tsx", icon: "" }))).toMatchObject({
    kind: "invalid",
    reason: expect.stringContaining("ivin.icon"),
  })
})

test.each([
  [null, "no package.json"],
  ["{", "not valid JSON"],
  [JSON.stringify({ name: "x" }), "no ivin key"],
  [manifest({ id: "Hello", ui: "src/ui.tsx" }), "ivin.id"],
  [manifest({ id: "../x", ui: "src/ui.tsx" }), "ivin.id"],
  [manifest({ id: "x", name: 3, ui: "src/ui.tsx" }), "ivin.name"],
  [
    manifest({ id: "x", ui: "src/ui.tsx", permissions: { harness: ["*"] } }),
    "ivin.permissions.harness",
  ],
  [manifest({ id: "session", server: "src/server.ts" }), "ivin's own events"],
  [manifest({ id: "x" }), "ivin.ui or ivin.server"],
  [manifest({ id: "x", server: 3 }), "ivin.server"],
  [manifest({ id: "x", ui: "" }), "ivin.ui"],
  [manifest({ id: "x", ui: "src/ui.tsx", slots: ["row-end"] }), "ivin.slots"],
  [manifest({ id: "x", ui: "src/ui.tsx", slots: ["other.row-end"] }), "ivin.slots"],
  [manifest({ id: "x", ui: "src/ui.tsx", slots: ["x.a", "x.a"] }), "ivin.slots"],
  [manifest({ id: "sidebar", ui: "src/ui.tsx", slots: ["sidebar.extra"] }), "ivin.id"],
  [manifest({ id: "x", ui: "src/ui.tsx", style: "src/style.scss" }), "ivin.style"],
])("%s is invalid, saying %s", (text, reason) => {
  const reading = readManifest(text)
  expect(reading.kind).toBe("invalid")
  expect(reading.kind === "invalid" && reading.reason).toContain(reason)
})

test("a manifest carries its declared permissions", () => {
  const permissions = {
    harness: ["beforeSpawn"],
    exec: ["gh"],
    fetch: ["*.github.com"],
    sessions: ["send", "create"],
    methods: ["github.query"],
  }
  const reading = readManifest(manifest({ id: "x", ui: "src/ui.tsx", permissions }))
  expect(reading.kind === "valid" && reading.manifest.permissions).toEqual(permissions)
})

test("a manifest carries its declared settings, and a malformed one is invalid", () => {
  const setting = { type: "number", default: 2, title: "Fold after", description: "Rows." }
  const valid = readManifest(manifest({ id: "x", ui: "src/ui.tsx", settings: { fold: setting } }))
  expect(valid.kind === "valid" && valid.manifest.settings).toEqual([
    { pluginId: "x", pluginName: "x", key: "fold", ...setting },
  ])
  const bad = readManifest(
    manifest({ id: "x", ui: "src/ui.tsx", settings: { fold: { ...setting, type: "date" } } }),
  )
  expect(bad.kind === "invalid" && bad.reason).toContain("ivin.settings.fold.type")
})

test("a manifest carries its views, and a view with several placements adds a placement setting", () => {
  const view = {
    title: "Terminal",
    icon: "terminal",
    placements: ["subView", "dialog"],
    defaultPlacement: "subView",
  }
  const valid = readManifest(manifest({ id: "x", ui: "src/ui.tsx", views: { shell: view } }))
  expect(valid.kind === "valid" && valid.manifest.views).toEqual([
    { name: "shell", ...view, restore: true },
  ])
  expect(valid.kind === "valid" && valid.manifest.settings).toMatchObject([
    { pluginId: "x", key: "shell.placement", default: "subView", values: ["subView", "dialog"] },
  ])
  const bad = readManifest(
    manifest({
      id: "x",
      ui: "src/ui.tsx",
      views: { shell: { ...view, defaultPlacement: "sheet" } },
    }),
  )
  expect(bad.kind === "invalid" && bad.reason).toContain("ivin.views.shell.defaultPlacement")
})

test("a manifest may have a server half alone, or both halves", () => {
  const server = readManifest(manifest({ id: "x", server: "src/server.ts" }))
  expect(server).toMatchObject({ kind: "valid", manifest: { ui: null, server: "src/server.ts" } })
  const both = readManifest(manifest({ id: "x", ui: "src/ui.tsx", server: "src/server.ts" }))
  expect(both).toMatchObject({
    kind: "valid",
    manifest: { ui: "src/ui.tsx", server: "src/server.ts" },
  })
})

test("protected methods are names without the plugin's id, each with a description", () => {
  const read = (protectedMethods: unknown) =>
    readManifest(JSON.stringify({ ivin: { id: "a", server: "s.ts", protectedMethods } }))
  expect(read({ query: "Read it" })).toMatchObject({
    manifest: { protectedMethods: { query: "Read it" } },
  })
  for (const wrong of [["query"], { "a.query": "Read it" }, { query: "" }, { query: true }]) {
    expect(read(wrong).kind).toBe("invalid")
  }
})
