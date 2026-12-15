import { Context } from "effect"

// Beside the database: the copies of the files attached to messages.
export class FileFolder extends Context.Service<FileFolder, { readonly path: string }>()(
  "ivin/server/FileFolder",
) {}
