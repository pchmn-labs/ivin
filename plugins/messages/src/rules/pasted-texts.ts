import { splitBlocks } from "@ivin/plugin-api/ui"

export const pastedTexts = (text: string): ReadonlyArray<string> =>
  splitBlocks(text).flatMap((part) => (part.type === "paste" ? [part.text] : []))
