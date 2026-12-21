import { expect, test } from "vitest"
import { nativeSlotDeclarations, pluginSlotDeclarations } from "./slot-declarations.ts"

test("the app's slots come with their props as written and the comment above each", () => {
  const source = `
import type { Session } from "./types.ts"

export interface SlotOptions { readonly order?: number }

export interface SlotProps {
  "transcript.toolCall": { readonly item: ToolCallItem; readonly sessionId: string }
  // Under the answer of a turn.
  // \`isLast\` is false once another turn starts.
  "transcript.turnEnd": {
    readonly sessionId: string
    readonly calls: ReadonlyArray<ToolCallItem>
  }
  "composer.above": {
    readonly isEmptyComposer: (target: EventTarget | null) => boolean
  }
  /** A section of the sidebar, "quoted" { braces } inside. */
  "sidebar.section": Record<string, never>

  // A comment parted from the member by a blank line.

  "tabBar.body": Record<string, never>; "kind.union":
    | { readonly a: 1 }
    | { readonly b: 2 } // trailing
}

export type SlotName = keyof SlotProps
`
  expect(nativeSlotDeclarations(source)).toEqual([
    {
      name: "transcript.toolCall",
      props: "{ readonly item: ToolCallItem; readonly sessionId: string }",
      doc: null,
    },
    {
      name: "transcript.turnEnd",
      props: "{\n  readonly sessionId: string\n  readonly calls: ReadonlyArray<ToolCallItem>\n}",
      doc: "Under the answer of a turn.\n`isLast` is false once another turn starts.",
    },
    {
      name: "composer.above",
      props: "{\n  readonly isEmptyComposer: (target: EventTarget | null) => boolean\n}",
      doc: null,
    },
    {
      name: "sidebar.section",
      props: "Record<string, never>",
      doc: 'A section of the sidebar, "quoted" { braces } inside.',
    },
    { name: "tabBar.body", props: "Record<string, never>", doc: null },
    {
      name: "kind.union",
      props: "| { readonly a: 1 }\n  | { readonly b: 2 }",
      doc: null,
    },
  ])
})

test("a plugin's slots are read only from its augmentations of @ivin/plugin-api/ui", () => {
  const source = `
import { defineUi } from "@ivin/plugin-api/ui"

interface SlotProps { "not.this": string }

declare module "@ivin/plugin-api/ui" {
  interface SlotProps {
    // Under the shown panel.
    "my-plugin.panel-end": Record<string, never>
    "my-plugin.row": { readonly id: string }
    "my-plugin.cond": T
      extends string ? { readonly a: 1 } : never
  }
}

declare module '@ivin/plugin-api/server' {
  interface SlotProps { "not.this.either": string }
}

declare module '@ivin/plugin-api/ui' {
  export interface SlotProps { readonly "my-plugin.other"?: number }
}
`
  expect(pluginSlotDeclarations(source)).toEqual([
    { name: "my-plugin.panel-end", props: "Record<string, never>", doc: "Under the shown panel." },
    { name: "my-plugin.row", props: "{ readonly id: string }", doc: null },
    {
      name: "my-plugin.cond",
      props: "T\n  extends string ? { readonly a: 1 } : never",
      doc: null,
    },
    { name: "my-plugin.other", props: "number", doc: null },
  ])
})

test("a source with no SlotProps declares no slot", () => {
  expect(nativeSlotDeclarations("export const x = 1")).toEqual([])
  expect(pluginSlotDeclarations('declare module "@ivin/plugin-api/ui" {')).toEqual([])
})
