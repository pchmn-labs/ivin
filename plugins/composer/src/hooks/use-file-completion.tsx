import { useMemo } from "react"
import {
  ErrorMessage,
  useFileList,
  type CompletionSourceProps,
  type MessageFieldCompletion,
} from "@ivin/plugin-api/ui"
import {
  indexMentions,
  mentionsDraft,
  mentionsFor,
  nameOf,
  parentOf,
} from "../rules/file-mentions.ts"

export function useFileCompletion({
  sessionId,
  draftText,
}: CompletionSourceProps): MessageFieldCompletion {
  const { listing, retry } = useFileList(sessionId, mentionsDraft(draftText))
  const index = useMemo(
    () => (listing?.kind === "listed" ? indexMentions(listing.paths) : null),
    [listing],
  )
  const failed = listing?.kind === "failed" ? listing.failure : null
  return {
    trigger: "@",
    title: "Files and folders",
    items: (query) =>
      index === null
        ? []
        : mentionsFor(index, query).map(({ path, folder, match }) => {
            const parent = parentOf(path)
            return {
              id: path,
              label: `${nameOf(path)}${folder ? "/" : ""}`,
              insert: `${path}${folder ? "/" : ""}`,
              match,
              fileIcon: { folder },
              keepOpen: folder,
              ...(parent !== "" && { detail: parent }),
            }
          }),
    ...((listing === null || listing.kind === "deleted" || failed !== null) && {
      message:
        failed !== null ? (
          <ErrorMessage
            message="The files could not be listed. Enter sends the message as typed."
            {...(failed.retryable && { onRetry: retry })}
          />
        ) : (
          <>{listing === null ? "Listing files…" : "The working folder was deleted."}</>
        ),
    }),
    empty: (query) =>
      listing?.kind === "listed" && listing.paths.length === 0
        ? "This working folder has no files."
        : `No file or folder matches “@${query}”. Enter sends the message as typed.`,
    ...(listing?.kind === "listed" &&
      listing.truncated && {
        footer: `Only the first ${listing.paths.length.toLocaleString("en-US")} files are listed.`,
      }),
  }
}
