import { makeKeyedValues } from "@ivin/state/keyed-values"
import { fileKey } from "../rules/file-key.ts"
import type { CodeScroll } from "../../../core/components/code-view/code-view.tsx"

export const fileScrolls = makeKeyedValues<CodeScroll | undefined>(undefined)

export const fileScrollOf = (sessionId: string, workingFolder: string, path: string) =>
  fileScrolls.of(fileKey(sessionId, workingFolder, path))
