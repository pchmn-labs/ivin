import { makeKeyedValues } from "@ivin/state/keyed-values"
import { fileKey } from "../rules/file-key.ts"
import type { ShownLines } from "../../../core/components/code-view/code-view.tsx"

export const shownLines = makeKeyedValues<ShownLines | undefined>(undefined)

export const shownLinesOf = (sessionId: string, workingFolder: string, path: string) =>
  shownLines.of(fileKey(sessionId, workingFolder, path))
