import { expect, test } from "vitest"
import { permissionList, readMiniAppManifest } from "./manifest.ts"

const reading = (json: unknown) => readMiniAppManifest(JSON.stringify(json))
const message = (json: unknown) => {
  const result = reading(json)
  if (result.kind !== "invalid") throw new Error("expected an invalid manifest")
  return result.message
}

test("a manifest with only name and start takes the defaults", () => {
  expect(reading({ name: "Demo", start: "node server.js" })).toEqual({
    kind: "valid",
    manifest: {
      name: "Demo",
      icon: "",
      description: "",
      display: "page",
      accent: null,
      start: "node server.js",
      edit: null,
      permissions: [],
      methods: [],
      commands: [],
    },
  })
})

test("a full manifest is read as written", () => {
  const result = reading({
    name: "Demo",
    icon: "rocket",
    description: "A demo",
    display: "background",
    accent: "hue-1",
    start: "node server.js",
    edit: "vite",
    permissions: { notify: ["show"], sessions: ["read", "send"] },
    commands: [
      { id: "open", title: "Open" },
      { id: "find", title: "Find", description: "{ q }", input: { type: "object" } },
    ],
  })

  expect(result).toMatchObject({
    kind: "valid",
    manifest: {
      icon: "rocket",
      display: "background",
      accent: "hue-1",
      edit: "vite",
      permissions: ["notify.show", "sessions.read", "sessions.send"],
      methods: [],
      commands: [
        { id: "open", title: "Open" },
        { id: "find", title: "Find", description: "{ q }", input: { type: "object" } },
      ],
    },
  })
})

test("a missing or unreadable app.json is invalid", () => {
  expect(readMiniAppManifest(null)).toEqual({ kind: "invalid", message: "app.json is missing." })
  expect(readMiniAppManifest("{")).toEqual({
    kind: "invalid",
    message: "app.json is not valid JSON.",
  })
  expect(readMiniAppManifest("[]")).toEqual({
    kind: "invalid",
    message: "app.json must be an object.",
  })
})

test.each([
  [{ start: "x" }, "name must be a non-empty string."],
  [{ name: "", start: "x" }, "name must be a non-empty string."],
  [{ name: 1, start: "x" }, "name must be a non-empty string."],
  [{ name: "A" }, "start must be a non-empty string."],
  [{ name: "A", start: " " }, "start must be a non-empty string."],
  [{ name: "A", start: "x", icon: 3 }, "icon must be a string."],
  [{ name: "A", start: "x", description: {} }, "description must be a string."],
  [{ name: "A", start: "x", display: "tab" }, "display must be one of page, window, background."],
  [
    { name: "A", start: "x", accent: "#ff0000" },
    "accent must be one of hue-0, hue-1, hue-2, hue-3, hue-4, hue-5.",
  ],
  [{ name: "A", start: "x", edit: 1 }, "edit must be a string."],
  [
    { name: "A", start: "x", permissions: ["notify"] },
    'permissions must be an object of groups and their calls, such as { "sessions": ["read"] }.',
  ],
  [
    { name: "A", start: "x", permissions: { root: ["all"] } },
    'permissions: "root" is not a group (notify, composer, sessions, tabs, transcript, annotations, approvals, methods).',
  ],
  [
    { name: "A", start: "x", permissions: { sessions: "read" } },
    "permissions.sessions must be an array of strings.",
  ],
  [
    { name: "A", start: "x", permissions: { sessions: ["list"] } },
    'permissions.sessions: "list" is not a call (read, send, create).',
  ],
  [
    { name: "A", start: "x", permissions: { sessions: [{ toString: null }] } },
    'permissions.sessions: {"toString":null} is not a call (read, send, create).',
  ],
  [
    { name: "A", start: "x", commands: [{ id: "a", title: "A", input: [] }] },
    'commands: "a"\'s input must be a JSON schema object.',
  ],
  [{ name: "A", start: "x", commands: {} }, "commands must be an array."],
  [
    { name: "A", start: "x", commands: [{ id: "tools.run", title: "Run" }] },
    'commands: "tools.run" must use letters, digits, - and _ only.',
  ],
  [
    {
      name: "A",
      start: "x",
      commands: [
        { id: "a", title: "A" },
        { id: "a", title: "B" },
      ],
    },
    'commands: "a" is declared twice.',
  ],
  [
    { name: "A", start: "x", commands: [{ id: "a" }] },
    "commands must hold objects with a string id and a string title.",
  ],
  [
    { name: "A", start: "x", commands: ["a"] },
    "commands must hold objects with a string id and a string title.",
  ],
])("%j is invalid: %s", (json, expected) => {
  expect(message(json)).toBe(expected)
})

test("an empty edit command counts as none", () => {
  expect(reading({ name: "A", start: "x", edit: "" })).toMatchObject({
    manifest: { edit: null },
  })
})

test("the permission list is sorted and has no duplicates", () => {
  const result = reading({
    name: "A",
    start: "x",
    permissions: { sessions: ["send", "read", "send"], notify: ["show"] },
  })
  if (result.kind !== "valid") throw new Error("invalid")

  expect(permissionList(result.manifest)).toEqual(["notify.show", "sessions.read", "sessions.send"])
})

test("permissions.methods lists protected methods beside call, and each counts as a permission", () => {
  const read = (methods: unknown) =>
    readMiniAppManifest(JSON.stringify({ name: "A", start: "x", permissions: { methods } }))
  const result = read(["call", "github.query"])
  if (result.kind !== "valid") throw new Error(result.message)
  expect(result.manifest).toMatchObject({
    permissions: ["methods.call"],
    methods: ["github.query"],
  })
  expect(permissionList(result.manifest)).toEqual(["methods.call", "methods.github.query"])
  expect(read(["query"]).kind).toBe("invalid")
})
