import type { ImageSpace } from "@ivin/contracts/transcript"
import { byteSize } from "../../../shared/rules/byte-size.ts"

// A number: the images sent more than that many days ago.
export type DeleteScope = number | "all" | "inactive"

export const imageSelectionOf = (scope: DeleteScope) =>
  scope === "all"
    ? {}
    : scope === "inactive"
      ? { inactiveSessions: true }
      : { olderThanDays: scope }

const count = (n: number, one: string) => `${n.toLocaleString("en")} ${one}${n === 1 ? "" : "s"}`

export const imageCount = (n: number) => count(n, "image")

const isEmpty = (space: ImageSpace) => space.images + space.files === 0

// The attached files' copies are named only when there are some.
const storedCount = (space: ImageSpace) =>
  space.files === 0
    ? imageCount(space.images)
    : space.images === 0
      ? count(space.files, "file")
      : `${imageCount(space.images)} and ${count(space.files, "file")}`

export const storedImagesSummary = (space: ImageSpace) =>
  isEmpty(space) ? "No image is stored." : storedCount(space)

export const olderImagesSummary = (space: ImageSpace, days: number) =>
  isEmpty(space)
    ? `No image is older than ${count(days, "day")}.`
    : `${storedCount(space)} · ${byteSize(space.bytes)}`

export const inactiveImagesSummary = (space: ImageSpace) =>
  isEmpty(space)
    ? "No inactive session has an image."
    : `${storedCount(space)} · ${byteSize(space.bytes)}`

export const deleteImagesTitle = (scope: DeleteScope, space: ImageSpace) =>
  scope === "all"
    ? space.images + space.files === 1
      ? `Delete the stored ${space.images === 1 ? "image" : "file"}?`
      : `Delete all ${storedCount(space)}?`
    : scope === "inactive"
      ? `Delete ${storedCount(space)} of inactive sessions?`
      : `Delete ${storedCount(space)} ${space.files > 0 ? "sent or attached" : "sent"} more than ${count(scope, "day")} ago?`

export const deleteImagesDescription = (space: ImageSpace) =>
  `This frees ${byteSize(space.bytes)}. ${
    space.images + space.files === 1
      ? space.images === 1
        ? "Its message keeps its text and shows the image as deleted."
        : "Its message keeps its text."
      : space.images === 0
        ? "Their messages keep their text."
        : "Their messages keep their text and show each image as deleted."
  } This cannot be undone.`

export const DAYS_INVALID = "Enter a whole number of days, 1 or more."
export const SPACE_NOT_READ = "The space the images take could not be read. Try again."
export const IMAGES_NOT_DELETED = "The images could not be deleted. Try again."
