import type { UiPlugin } from "@ivin/plugin-api/ui"
import "./variants.css"

export interface Variant {
  readonly name: string
  // Adds the variant to the app, as a plugin does.
  readonly activate: UiPlugin
}

function ExampleLine() {
  return <div className="proto-example">Example variant</div>
}

export const VARIANTS: ReadonlyArray<Variant> = [
  {
    name: "Example",
    activate: (ctx) => ctx.slots.add("composer.above", ExampleLine, { name: "example" }),
  },
]
