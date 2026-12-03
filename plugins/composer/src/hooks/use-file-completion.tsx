import { useMemo } from "react"
import {
  ErrorMessage,
  useFileList,
  useOutsideFolder,
  type CompletionItem,
  type CompletionSourceProps,
  type MessageFieldCompletion,
} from "@ivin/plugin-api/ui"
import {
  folderInsert,
  indexMentions,
  isOutsideQuery,
  mentionsDraft,
  mentionsFor,
  nameOf,
  outsideDraftFolder,
  outsideFolderOf,
  outsideMentionsFor,
  parentOf,
  quoted,
  startsAtRoot,
} from "../rules/file-mentions.ts"

export function useFileCompletion({
  sessionId,
  draftText,
}: CompletionSourceProps): MessageFieldCompletion {
  const { listing, retry } = useFileList(sessionId, mentionsDraft(draftText))
  const outsideFolder = outsideDraftFolder(draftText)
  const outside = useOutsideFolder(sessionId, outsideFolder)
  const index = useMemo(
    () => (listing?.kind === "listed" ? indexMentions(listing.paths) : null),
    [listing],
  )
  const failed = listing?.kind === "failed" ? listing.failure : null
  const outsideListed = outside.listing?.kind === "listed" ? outside.listing : null
  const outsideFailed = outside.listing?.kind === "failed" ? outside.listing.failure : null
  const outsideItems = (query: string): ReadonlyArray<CompletionItem> => {
    const folder = outsideFolderOf(query)
    if (outsideListed === null || folder !== outsideFolder) return []
    const absolute = (name: string) => `${outsideListed.folder.replace(/\/$/, "")}/${name}`
    return outsideMentionsFor(
      outsideListed.entries.map(({ name, kind }) => ({ name, folder: kind === "folder" })),
      query,
    ).map(({ name, folder: isFolder, match }) => ({
      id: absolute(name),
      label: `${name}${isFolder ? "/" : ""}`,
      insert: isFolder ? folderInsert(`${folder}${name}/`) : quoted(absolute(name)),
      match,
      fileIcon: { folder: isFolder },
      keepOpen: isFolder,
    }))
  }
  const insideItems = (query: string): ReadonlyArray<CompletionItem> =>
    index === null
      ? []
      : mentionsFor(index, query).map(({ path, folder, match }) => {
          const parent = parentOf(path)
          return {
            id: path,
            label: `${nameOf(path)}${folder ? "/" : ""}`,
            insert: folder ? folderInsert(`${path}/`) : quoted(path),
            match,
            fileIcon: { folder },
            keepOpen: folder,
            ...(parent !== "" && { detail: parent }),
          }
        })
  const showsOutside = outsideFolder !== null && !lastWordIsInside(draftText)
  const message = showsOutside ? (
    outsideFailed !== null ? (
      <ErrorMessage
        message={`${outsideFailed.text} Enter sends the message as typed.`}
        {...(outsideFailed.retryable && { onRetry: outside.retry })}
      />
    ) : outside.listing === null ? (
      "Listing files…"
    ) : null
  ) : listing === null || listing.kind === "deleted" || failed !== null ? (
    failed !== null ? (
      <ErrorMessage
        message="The files could not be listed. Enter sends the message as typed."
        {...(failed.retryable && { onRetry: retry })}
      />
    ) : listing === null ? (
      "Listing files…"
    ) : (
      "The working folder was deleted."
    )
  ) : null
  return {
    trigger: "@",
    title: "Files and folders",
    closedFor: startsAtRoot,
    items: (query) => (isOutsideQuery(query) ? outsideItems(query) : insideItems(query)),
    ...(message !== null && { message }),
    empty: (query) =>
      isOutsideQuery(query)
        ? outsideListed?.entries.length === 0 && outsideFolderOf(query) === outsideFolder
          ? "This folder is empty."
          : `No file or folder matches “@${query}”. Enter sends the message as typed.`
        : listing?.kind === "listed" && listing.paths.length === 0
          ? "This working folder has no files."
          : `No file or folder matches “@${query}”. Enter sends the message as typed.`,
    ...(!showsOutside &&
      listing?.kind === "listed" &&
      listing.truncated && {
        footer: `Only the first ${listing.paths.length.toLocaleString("en-US")} files are listed.`,
      }),
  }
}

// `outsideDraftFolder` already names the last `@../` word; a later `@` word is the one typed now.
const lastWordIsInside = (text: string) => {
  const last = [...text.matchAll(/(?:^|\s)@(?:"([^"\n]*)"?|(\S*))/g)].at(-1)
  const query = last?.[1] ?? last?.[2]
  return query !== undefined && !isOutsideQuery(query)
}
