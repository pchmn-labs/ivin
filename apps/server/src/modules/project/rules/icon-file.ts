import type { ProjectIconMediaType } from "@ivin/contracts/project"

export const MAX_ICON_BYTES = 1024 * 1024

const TYPES: Record<string, ProjectIconMediaType> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
}

// Told by the extension, as the desktop app's file dialog filters.
export const iconMediaType = (file: string): ProjectIconMediaType | undefined =>
  TYPES[file.slice(file.lastIndexOf(".") + 1).toLowerCase()]

export const iconExtension = (mediaType: ProjectIconMediaType) =>
  mediaType === "image/svg+xml" ? "svg" : mediaType.slice("image/".length).replace("jpeg", "jpg")
