import { MAX_ATTACHED_FILE_BYTES } from "@ivin/contracts/attached-file"
import { byteSize } from "../../../shared/rules/byte-size.ts"

export type FileRefusal = {
  readonly name: string
  readonly reason: "folder" | "size" | "unreadable" | "no-path" | "failed"
}

export const fileRefusal = (file: { readonly size: number }) =>
  file.size > MAX_ATTACHED_FILE_BYTES ? ("size" as const) : null

const one = ({ name, reason }: FileRefusal) => {
  switch (reason) {
    case "folder":
      return `${name} is a folder. Attach the files inside it.`
    case "size":
      return `${name} is larger than ${byteSize(MAX_ATTACHED_FILE_BYTES)}, the most a file can be.`
    case "unreadable":
      return `${name} could not be read.`
    case "no-path":
      return `${name} is not a file on this computer. Save it first, then attach it.`
    case "failed":
      return `${name} could not be attached. Try again.`
  }
}

export const fileRefusalMessage = (refused: ReadonlyArray<FileRefusal>): string | null => {
  const [only] = refused
  if (only === undefined) return null
  if (refused.length === 1) return one(only)
  return `${refused.length} files were not attached: ${refused.map((r) => r.name).join(", ")}.`
}
