const maxLines = 20
const maxChars = 3000

export const lineCount = (text: string) => text.replace(/\n$/, "").split("\n").length

export const isBigPaste = (text: string) => text.length > maxChars || lineCount(text) > maxLines

// The agent reads the text as it is; `chars` lets the window find the end of a block whatever it holds.
export const pastedBlock = (text: string) =>
  `<pasted-text chars="${text.length}">\n${text}\n</pasted-text>`
