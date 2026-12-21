import { extendBlocks, splitBlocks } from "../../transcript/rules/split-blocks.ts"
import { linkTargetsOf } from "./file-link.ts"

export interface BlockTargets {
  readonly text: string
  readonly blocks: ReadonlyArray<string>
  readonly targets: ReadonlyArray<ReadonlyArray<string>>
}

export const NO_BLOCK_TARGETS: BlockTargets = { text: "", blocks: [], targets: [] }

// Streamed text only grows: a finished block keeps its targets and only the last one is searched again.
export const extendBlockTargets = (previous: BlockTargets, text: string): BlockTargets => {
  if (previous.text === text) return previous
  const blocks = previous.blocks.length === 0 ? splitBlocks(text) : extendBlocks(previous, text)
  const targets = blocks.map((block, index) =>
    block === previous.blocks[index] ? previous.targets[index]! : linkTargetsOf(block),
  )
  return { text, blocks, targets }
}
