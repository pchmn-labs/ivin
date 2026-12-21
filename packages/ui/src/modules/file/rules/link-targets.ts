import { extendBlocks, splitBlocks } from "../../transcript/rules/split-blocks.ts"
import { linkTargetsOf } from "./file-link.ts"

export interface BlockTargets {
  readonly text: string
  // Null until the text first changes: a text that never streams is not lexed.
  readonly blocks: ReadonlyArray<string> | null
  readonly targets: ReadonlyArray<ReadonlyArray<string>>
}

export const NO_BLOCK_TARGETS: BlockTargets = { text: "", blocks: [], targets: [] }

// Streamed text only grows: a finished block keeps its targets and only the last one is searched again.
export const extendBlockTargets = (previous: BlockTargets, text: string): BlockTargets => {
  if (previous.text === text) return previous
  if (previous === NO_BLOCK_TARGETS) return { text, blocks: null, targets: [linkTargetsOf(text)] }
  const blocks =
    previous.blocks === null || previous.blocks.length === 0
      ? splitBlocks(text)
      : extendBlocks({ text: previous.text, blocks: previous.blocks }, text)
  const targets = blocks.map((block, index) =>
    block === previous.blocks?.[index] ? previous.targets[index]! : linkTargetsOf(block),
  )
  return { text, blocks, targets }
}
