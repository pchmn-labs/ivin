import { lineCount } from "@ivin/contracts/pasted-text"

export const pastedSize = (text: string) => {
  const lines = lineCount(text)
  return lines > 1
    ? `${lines.toLocaleString("en-US")} lines`
    : `${text.length.toLocaleString("en-US")} characters`
}

export const pastedLabel = (text: string) => `Pasted text · ${pastedSize(text)}`
