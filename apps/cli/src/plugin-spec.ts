import type {
  PluginCommand,
  PluginSpec,
  PluginSpecSlot,
  PluginStatus,
  SlotContribution,
} from "@ivin/contracts/plugin"
import { Effect } from "effect"
import { CommandFailed, type Command } from "./command.ts"
import { Server } from "./connection.ts"
import { oneLine } from "./one-line.ts"

// With `plugin`: its own slots with every contribution, and the other slots it adds to with its contributions only.
export const scopeSpec = (spec: PluginSpec, plugin: string | null): PluginSpec => {
  if (plugin === null) return spec
  const slots = spec.slots.flatMap((slot): PluginSpecSlot[] => {
    if (slot.plugin === plugin) return [slot]
    const own = slot.contributions?.filter(({ pluginId }) => pluginId === plugin) ?? []
    return own.length === 0 ? [] : [{ ...slot, contributions: own }]
  })
  return {
    ...spec,
    plugins: spec.plugins.filter(({ id }) => id === plugin),
    slots,
    commands: spec.commands.filter((command) => command.plugin === plugin),
  }
}

const indent = (text: string, by: string) => text.replace(/\n/g, `\n${by}`)

const pluginText = ({ id, source, ui, server, description, folder }: PluginStatus) =>
  [
    `${id}  ${source}  ui: ${ui}  server: ${server}`,
    ...(description === undefined ? [] : [`  ${oneLine(description)}`]),
    ...(folder === undefined ? [] : [`  ${folder}`]),
  ].join("\n")

const contributionText = ({ id, pluginId, order, replaces, tool }: SlotContribution) =>
  `${id} (${[
    `plugin ${pluginId}`,
    `order ${order}`,
    ...(tool === null ? [] : [`tool ${tool}`]),
    ...(replaces === null ? [] : [`replaces ${replaces}`]),
  ].join(", ")})`

const slotText = ({ name, plugin, props, doc, contributions }: PluginSpecSlot) =>
  [
    `${name}  (${plugin ?? "app"})`,
    ...(doc === null ? [] : [`  ${indent(doc, "  ")}`]),
    `  props: ${props === null ? "not typed by a declare module" : indent(props, "  ")}`,
    ...(contributions === null || contributions.length === 0
      ? []
      : contributions.map((contribution) => `  + ${contributionText(contribution)}`)),
  ].join("\n")

const commandText = ({ command, plugin, description }: PluginCommand) =>
  `${command}  (${plugin})\n  ${description ?? "no description"}`

const section = (title: string, items: ReadonlyArray<string>, empty: string) =>
  `${title}\n${items.length === 0 ? `  ${empty}` : items.map((item) => `  ${indent(item, "  ")}`).join("\n")}`

const slotsText = (spec: PluginSpec) =>
  section(
    spec.slots.some(({ contributions }) => contributions === null)
      ? "Slots (no window is connected: contributions unknown)"
      : "Slots",
    spec.slots.map(slotText),
    "No slot.",
  )

export const specText = (spec: PluginSpec, slotsOnly: boolean) =>
  slotsOnly
    ? slotsText(spec)
    : [
        section("Plugins", spec.plugins.map(pluginText), "No plugin."),
        slotsText(spec),
        section(
          "Server commands",
          spec.commands.map(commandText),
          "No command registered, or the plugin host is not running.",
        ),
        spec.types === null
          ? "Types\n  The server runs without plugins."
          : section(
              "Types",
              Object.entries(spec.types).map(([name, path]) => `${name}: ${path}`),
              "",
            ),
      ].join("\n\n")

export const pluginSpec: Command = {
  name: "plugin spec",
  summary:
    "Print what a plugin can build on in the running app: plugins, slots with their props and contributions, server commands, API type files",
  usage: "ivin plugin spec [--slots] [--plugin <id>]",
  description:
    "Prints the plugins with their state, description and folder; every slot, the app's and those active plugins declare, with the type of its props, its comment and the contributions the window shows in it (`id`, plugin, `order`, `tool`, `replaces`), which `replaces` takes; the commands the server halves registered; and the paths of the `@ivin/plugin-api` declaration files to read for hooks and components. Contributions are unknown while no window is connected (null in --json). --slots prints only the slots. --plugin keeps that plugin, its commands, its own slots and the slots it adds to.",
  options: {
    slots: { type: "boolean", description: "Print only the slots" },
    plugin: { type: "string", value: "id", description: "Keep only what concerns this plugin" },
  },
  maxArguments: 0,
  run: (input) =>
    Effect.gen(function* () {
      const plugin = typeof input.values["plugin"] === "string" ? input.values["plugin"] : null
      const slotsOnly = input.values["slots"] === true
      const { client } = yield* Server
      const full = yield* client["plugin.spec"]()
      if (plugin !== null && !full.plugins.some(({ id }) => id === plugin)) {
        return yield* new CommandFailed({
          reason: "pluginNotFound",
          message: `No plugin has the id ${plugin}: \`ivin plugin list\` lists them.`,
        })
      }
      const spec = scopeSpec(full, plugin)
      return {
        ok: true,
        text: specText(spec, slotsOnly),
        json: slotsOnly ? { slots: spec.slots } : { ...spec },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
