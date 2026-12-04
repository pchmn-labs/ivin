// html and svg are left out: a browser runs their JavaScript (ADR-0015).
const SAFE_EXTENSIONS: ReadonlySet<string> = new Set(
  (
    "png jpg jpeg gif webp heic tiff bmp ico pdf " +
    "mp3 m4a wav flac ogg mp4 mov m4v webm mkv " +
    "docx xlsx pptx odt ods odp pages numbers key rtf " +
    "txt md csv json log"
  ).split(" "),
)

export const isSafeToOpenWithSystem = (path: string): boolean => {
  const name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1)
  const dot = name.lastIndexOf(".")
  return dot > 0 && SAFE_EXTENSIONS.has(name.slice(dot + 1).toLowerCase())
}
