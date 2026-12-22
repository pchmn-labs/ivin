import { Context } from "effect"

// A URL the desktop app serves the file at, once the server has checked it may be read.
export class FileUrls extends Context.Service<
  FileUrls,
  { readonly sign: (path: string, version: string) => string }
>()("ivin/server/FileUrls") {}
