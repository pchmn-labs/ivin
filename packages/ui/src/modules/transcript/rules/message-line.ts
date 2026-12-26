import { withAttachedFileLabels } from "@ivin/contracts/attached-file"
import { withBlockLabels } from "@ivin/contracts/message-block"
import { plainText } from "./message-marks.ts"

// The first line of a message that holds words, without its Markdown marks.
export const messageLine = (text: string) =>
  withAttachedFileLabels(withBlockLabels(text))
    .split("\n")
    .map(plainText)
    .find((line) => line !== "") ?? ""
