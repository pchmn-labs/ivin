# Sent images are files beside the database, served to the window by the desktop app

The images a user sends are files beside the database, with a row each in SQLite that keeps the image's session and number. The desktop app serves the files to the window through a protocol of its own, so an `<img>` loads its file directly and the window decodes and caches it.

Each image has a small WebP thumbnail file beside it, which every thumbnail in the window loads; an image stored without one gets it the first time the window asks. Once a session has no tab, its images are re-encoded as WebP when that is smaller. Images are deleted only when the user asks; the rows stay, marked deleted, so a message keeps its image's marker and number.

## Considered options

- **The bytes in SQLite, fetched over the RPC**: rejected because the database would grow with every screenshot and not shrink without `VACUUM`, and each image would cross the RPC in base64, then stay in the window's memory.
- **The files with no row**: rejected because nothing would keep two images of a session from taking the same number.
- **Compressing when a session is archived, or right after sending**: rejected because users rarely archive, and the session in use would show degraded images.
- **Rewriting the events with the compressed type**: rejected because events record what was sent and are never rewritten.
- **`sharp` for the encoding**: rejected because it is a native module to ship per platform; the encoding runs on WebAssembly codecs in a worker instead, since a large screenshot takes most of a second and the server answers every RPC on one thread.
- **Electron's `nativeImage`**: rejected because it encodes no WebP and does not exist in the server's utility process.
- **Deleting old images after a retention period**: rejected because an image would disappear without the user asking.
