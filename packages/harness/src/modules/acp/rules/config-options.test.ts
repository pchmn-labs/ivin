import { expect, test } from "vitest"
import { openCodeModelName } from "../../opencode/rules/model-name.ts"
import { openCodePermissionModes } from "../../opencode/rules/permission-modes.ts"
import { type ConfigOption, acpRunOptions, agentModes, configChange } from "./config-options.ts"

const select = (
  id: string,
  category: string,
  currentValue: string,
  values: string[],
): ConfigOption => ({
  id,
  name: id,
  category,
  type: "select",
  currentValue,
  options: values.map((value) => ({ value, name: value.toUpperCase() })),
})

const options: ConfigOption[] = [
  {
    ...select("model", "model", "a/one", []),
    options: [
      { value: "a/one", name: "One" },
      { group: "b", name: "B", options: [{ value: "b/two", name: "Two", description: "fast" }] },
    ],
  },
  select("effort", "thought_level", "default", ["low", "high", "default"]),
  select("mode", "mode", "plan", ["plan", "build"]),
]

test("run options list the agent's models, flattened from groups they keep as a heading, each with the listed efforts", () => {
  const offered = acpRunOptions(options, agentModes)

  expect(offered.model).toEqual({
    values: [
      {
        value: "a/one",
        name: "One",
        description: null,
        efforts: ["low", "high", "default"],
        older: false,
      },
      {
        value: "b/two",
        name: "Two",
        description: "fast",
        efforts: ["low", "high", "default"],
        older: false,
        group: "B",
      },
    ],
    default: "a/one",
  })
  expect(offered.effort.default).toBe("default")
  expect(offered.permissionMode).toEqual({
    values: [
      { value: "plan", name: "PLAN", description: null },
      { value: "build", name: "BUILD", description: null },
    ],
    default: "plan",
  })
})

test("OpenCode adds a manual mode, first and by default, that runs build asking before changes", () => {
  const { permissionMode } = acpRunOptions(options, openCodePermissionModes)
  const manual = openCodePermissionModes.apply("manual", {})

  expect(permissionMode.default).toBe("manual")
  expect(permissionMode.values.map((value) => value.value)).toEqual(["manual", "plan", "build"])
  expect(manual.mode).toBe("build")
  expect(JSON.parse(manual.env["OPENCODE_CONFIG_CONTENT"]!)).toEqual({
    permission: { edit: "ask", bash: "ask" },
    agent: { build: { permission: { edit: "ask", bash: "ask" } } },
  })
  expect(openCodePermissionModes.apply("plan", {})).toEqual({ mode: "plan", env: {} })
})

test("OpenCode's manual mode adds to the inline config it inherits and keeps its denials", () => {
  const inherited = JSON.stringify({
    model: "anthropic/claude",
    permission: "allow",
    agent: { build: { permission: { bash: "deny", webfetch: "allow" } }, plan: { model: "x" } },
  })
  const manual = openCodePermissionModes.apply("manual", { OPENCODE_CONFIG_CONTENT: inherited })

  expect(JSON.parse(manual.env["OPENCODE_CONFIG_CONTENT"]!)).toEqual({
    model: "anthropic/claude",
    permission: { "*": "allow", edit: "ask", bash: "ask" },
    agent: {
      build: { permission: { bash: "deny", webfetch: "allow", edit: "ask" } },
      plan: { model: "x" },
    },
  })
})

test("an agent with no config options offers empty run options", () => {
  expect(acpRunOptions([], agentModes)).toEqual({
    model: { values: [], default: "" },
    effort: { values: [], default: "" },
    permissionMode: { values: [], default: "" },
  })
})

test("a config change is sent only for an offered value the option does not have yet", () => {
  expect(configChange(options, "model", "b/two")).toEqual({ configId: "model", value: "b/two" })
  expect(configChange(options, "model", "a/one")).toBeNull()
  expect(configChange(options, "thought_level", "max")).toBeNull()
  expect(configChange([], "mode", "build")).toBeNull()
})

test("OpenCode's models take the provider before the slash of their name as their heading", () => {
  const offered = acpRunOptions(
    [
      {
        ...select("model", "model", "openrouter/openai/gpt", []),
        options: [
          { value: "openrouter/openai/gpt", name: "openrouter/GPT-6.3 Astra" },
          { value: "local", name: "Local" },
        ],
      },
    ],
    openCodePermissionModes,
    openCodeModelName,
  )

  expect(offered.model.values.map(({ name, group }) => ({ name, group }))).toEqual([
    { name: "GPT-6.3 Astra", group: "openrouter" },
    { name: "Local", group: undefined },
  ])
})
