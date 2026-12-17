import { useEffect, useMemo, useRef, useState } from "react"
import {
  ChangeList,
  Chips,
  CommittedBase,
  EmptyMessage,
  ErrorMessage,
  Stack,
  useChanges,
  type ChangeKind,
  useDiffOnScreen,
  useDiscardChanges,
  useOpenDiff,
  useOpenView,
  useKeyHint,
  Button,
  Tooltip,
  type ActionFailure,
  type ChangeGroup,
  type ChangeListRow,
  type CommittedBaseProps,
  type DiscardFailure,
  type Session,
} from "@ivin/plugin-api/ui"
import { changeItems } from "../rules/change-items.ts"
import type { Discarding } from "../rules/discarding.ts"
import { AREA, UNCOMMITTED, committedGroupOf, isCommittedGroup } from "../rules/groups.ts"
import { committedBlocksOf } from "../rules/committed-blocks.ts"
import { listError } from "../rules/list-error.ts"
import { FOLDER_DELETED, committedMessage, emptyMessages } from "../rules/messages.ts"

// The commits cannot be listed against this base, but another may be picked.
const UNLISTED = new Set(["no_origin", "no_default_branch", "no_merge_base"])
import type { OnScreen } from "../rules/on-screen.ts"
import { ALL, inRepository, repositoryChips } from "../rules/repository-filter.ts"
import { DiscardDialog } from "./discard-dialog.tsx"
import { ListingFailure } from "./listing-failure.tsx"

interface OpenFailure extends ActionFailure {
  readonly retry: () => void
}

export function ChangesOf({ session, onScreen }: { session: Session; onScreen: OnScreen }) {
  const { listing, retry } = useChanges(session.id, "working")
  const committed = useChanges(session.id, "committed")
  const openDiff = useOpenDiff()
  const openView = useOpenView()
  const viewAllHint = useKeyHint("View all changes", "allChanges.open")
  const discard = useDiscardChanges()
  const diffOnScreen = useDiffOnScreen(session.id)
  const [openFailure, setOpenFailure] = useState<OpenFailure | null>(null)
  const [discarding, setDiscarding] = useState<Discarding | null>(null)
  const [discardFailures, setDiscardFailures] = useState<ReadonlyMap<string, DiscardFailure>>(
    new Map(),
  )
  const [discardAllFailure, setDiscardAllFailure] = useState<DiscardFailure | null>(null)
  const focusedRow = useRef<ChangeListRow | null>(null)
  const [pickedRepository, setPickedRepository] = useState("")
  const allChanges = useMemo(() => (listing.kind === "listed" ? listing.changes : []), [listing])
  const listed = committed.listing.kind === "listed" ? committed.listing : null
  const repositories = listing.kind === "listed" ? listing.repositories : undefined
  const { chips, picked } = repositoryChips(
    repositories ?? [],
    [...allChanges, ...(listed?.changes ?? [])],
    pickedRepository,
  )
  const changes = useMemo(() => inRepository(allChanges, picked), [allChanges, picked])
  const committedChanges = useMemo(
    () => inRepository(listed?.changes ?? [], picked),
    [listed, picked],
  )

  // A session with no change at all keeps its one sentence, unless the base needs a word.
  const unlisted = UNLISTED.has(committed.listing.kind)
    ? (committed.listing as CommittedBaseProps["listing"])
    : null
  const committedBlocks = committedBlocksOf(
    listed?.repositories?.filter((repository) => picked === ALL || repository.name === picked) ?? [
      { listing: listed ?? unlisted },
    ],
    picked,
    changes.length > 0,
  )
  const committedGroupShown = committedBlocks.length > 0

  const askOne = (path: string) => {
    const change = changes.find((candidate) => candidate.path === path)
    if (change !== undefined) setDiscarding({ all: false, changes: [change] })
  }
  const askAll = () => {
    if (changes.length > 0) setDiscarding({ all: true, changes })
  }
  useEffect(() => {
    onScreen.current = {
      discardFocused: () => {
        const row = focusedRow.current
        if (row?.groupId === UNCOMMITTED) askOne(row.id)
      },
      discardAll: askAll,
    }
    return () => {
      onScreen.current = null
    }
  })

  const groups: ReadonlyArray<ChangeGroup> = [
    ...(changes.length > 0
      ? [
          {
            id: UNCOMMITTED,
            heading: "Uncommitted",
            label: "Uncommitted changes",
            items: changeItems(changes).map((item) => {
              const failure = discardFailures.get(item.id)
              return failure === undefined ? item : { ...item, error: listError(failure) }
            }),
            onDiscard: askOne,
            discardCommand: "changes.discard",
            discardAll: {
              label:
                picked === ALL
                  ? "Discard all uncommitted changes"
                  : `Discard all uncommitted changes in ${picked}`,
              onDiscard: askAll,
              command: "changes.discardAll",
            },
            ...(discardAllFailure !== null && { error: listError(discardAllFailure) }),
          },
        ]
      : []),
    ...committedBlocks.map(({ repository, listing, changes: blockChanges }) => ({
      id: committedGroupOf(repository?.name),
      heading: "Committed",
      ...(repository !== undefined && { headingDetail: repository.name }),
      label:
        repository === undefined ? "Committed changes" : `Committed changes in ${repository.name}`,
      header: (
        <CommittedBase
          session={session}
          listing={listing}
          {...(repository !== undefined && { repository })}
        />
      ),
      empty:
        listing.kind === "listed"
          ? "This branch has no commit of its own."
          : (committedMessage(listing) ?? ""),
      items: changeItems(blockChanges),
    })),
  ]

  const hasChanges = changes.length > 0 || committedChanges.length > 0

  const run = async (path: string, kind: ChangeKind) => {
    setOpenFailure(null)
    const failure = await openDiff(session.id, path, kind)
    if (failure !== undefined) setOpenFailure({ ...failure, retry: () => void run(path, kind) })
  }
  const openAll = async () => {
    setOpenFailure(null)
    const failure = await openView(session.id, "changes/all", {})
    if (failure !== undefined) setOpenFailure({ ...failure, retry: () => void openAll() })
  }
  const confirm = async (target: Discarding) => {
    setDiscarding(null)
    const paths = target.changes.map((change) => change.path)
    if (target.all) setDiscardAllFailure(null)
    const failure = await discard(session.id, paths)
    if (target.all) return setDiscardAllFailure(failure ?? null)
    setDiscardFailures((failures) => {
      const next = new Map(failures)
      for (const path of paths) {
        if (failure === undefined) next.delete(path)
        else next.set(path, failure)
      }
      return next
    })
  }

  switch (listing.kind) {
    case "loading":
      return null
    case "deleted":
      return <EmptyMessage>{FOLDER_DELETED}</EmptyMessage>
    case "not_repository":
      return (
        <EmptyMessage>
          This working folder is not in a git repository, so it has no changes to show.
        </EmptyMessage>
      )
    case "failed":
      return <ListingFailure listing={listing} retry={retry} />
    case "listed": {
      const empty = emptyMessages(changes.length, committed.listing, committedGroupShown)
      return (
        <Stack direction="column" gap={3}>
          {openFailure !== null && (
            <ErrorMessage
              message={openFailure.text}
              {...(openFailure.retryable && { onRetry: openFailure.retry })}
            />
          )}
          {hasChanges && (
            <Tooltip content={viewAllHint}>
              <Button variant="ghost" size="sm" icon="diff" onClick={() => void openAll()}>
                View all changes
              </Button>
            </Tooltip>
          )}
          {chips.length > 0 && (
            <Chips
              label="Repository"
              options={chips}
              value={picked}
              onChange={setPickedRepository}
            />
          )}
          {empty.uncommitted !== null && <EmptyMessage>{empty.uncommitted}</EmptyMessage>}
          {groups.length > 0 && (
            <ChangeList
              label="Changes"
              area={AREA}
              groups={groups}
              selected={
                diffOnScreen !== null
                  ? {
                      groupId:
                        diffOnScreen.kind === "committed"
                          ? committedGroupOf(
                              committedBlocks.find(({ changes: blockChanges }) =>
                                blockChanges.some(({ path }) => path === diffOnScreen.path),
                              )?.repository?.name,
                            )
                          : UNCOMMITTED,
                      id: diffOnScreen.path,
                    }
                  : null
              }
              onOpen={(row) =>
                void run(row.id, isCommittedGroup(row.groupId) ? "committed" : "working")
              }
              onFocusRow={(row) => {
                focusedRow.current = row
              }}
            />
          )}
          {empty.committed !== null && <EmptyMessage>{empty.committed}</EmptyMessage>}
          {committed.listing.kind === "failed" && (
            <ListingFailure listing={committed.listing} retry={committed.retry} />
          )}
          <DiscardDialog
            discarding={discarding}
            onCancel={() => setDiscarding(null)}
            onConfirm={(target) => void confirm(target)}
          />
        </Stack>
      )
    }
  }
}
