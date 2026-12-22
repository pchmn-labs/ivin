// PROTOTYPE for #870, throwaway. Puts the variants in the app, as a plugin.
import { defineUi } from "@ivin/plugin-api/ui"
import { Fragment } from "react"
import { DockedSlot } from "./docked.tsx"
import { Head } from "./head.tsx"
import { Log } from "./log.tsx"
import { Outline } from "./outline.tsx"
import { SubagentSlot } from "./subagent.tsx"
import { shownCase, useTodos } from "./todos.ts"
import "./todo.css"

function InTurn() {
  const { variant, run, ended, todos } = useTodos()
  if (shownCase === "subagent" || variant === "Docked") return null
  return (
    <Fragment key={run}>
      {/* An ended turn is folded, so what is left of its list shows under its line in the three variants. */}
      {(variant === "Head" || (ended && todos.length > 0)) && <Head />}
      {variant === "Log" && <Log />}
      {variant === "Outline" && <Outline />}
    </Fragment>
  )
}

export const activate = defineUi((ctx) => {
  ctx.commands.register("todo.toggle", { title: "Show or hide the to-dos" })
  ctx.keybindings.add({ key: "mod+shift+l", command: "todo.toggle" })
  ctx.slots.add("composer.above", DockedSlot, { name: "docked", order: 10 })
  ctx.slots.add("window.overlay", InTurn, { name: "in-turn" })
  ctx.slots.add("window.overlay", SubagentSlot, { name: "subagent" })
})
