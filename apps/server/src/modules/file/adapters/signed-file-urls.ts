import { randomBytes } from "node:crypto"
import { signedFileUrl } from "@ivin/contracts/file-url"
import { Layer } from "effect"
import { FileUrls } from "../usecases/file-urls.ts"

// The desktop app's key, read once and dropped, so no agent or plugin the server starts inherits it.
const key = process.env["IVIN_FILE_URL_KEY"] ?? randomBytes(32).toString("hex")
delete process.env["IVIN_FILE_URL_KEY"]

export const layerSignedFileUrls = Layer.succeed(FileUrls)({
  sign: (path, version) => signedFileUrl(key, path, version),
})
