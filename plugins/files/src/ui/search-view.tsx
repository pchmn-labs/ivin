import { useState } from "react"
import {
  Disclosure,
  EmptyMessage,
  ErrorMessage,
  IconButton,
  SearchField,
  Stack,
  Switch,
  Text,
  TextSearchResults,
  useOpenFile,
  useTextSearch,
  type ActionFailure,
  type Session,
  type TextSearchLine,
} from "@ivin/plugin-api/ui"
import { useSettled } from "../hooks/use-settled.ts"
import { FOLDER_DELETED } from "../rules/messages.ts"
import { queryOf, resultsSummary, scopeOf, type SearchForm } from "../rules/text-search.ts"
import { OpenFailure } from "./open-failure.tsx"

const TYPING_PAUSE = 250

export function SearchView({
  session,
  folder,
  form,
  setForm,
  focusRequest,
  onBack,
}: {
  session: Session
  folder: string | undefined
  form: SearchForm
  setForm: (update: (current: SearchForm) => SearchForm) => void
  // Changes each time the query field should take the focus.
  focusRequest: number
  onBack: () => void
}) {
  const query = queryOf(form)
  const searched = useSettled(query, JSON.stringify(query), TYPING_PAUSE)
  const { result, retry } = useTextSearch(session.id, searched, folder)
  const openFile = useOpenFile()
  const [opened, setOpened] = useState<{ path: string; line: number } | null>(null)
  const [openFailure, setOpenFailure] = useState<({ path: string } & ActionFailure) | null>(null)
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  const set =
    <K extends keyof SearchForm>(key: K) =>
    (value: SearchForm[K]) =>
      setForm((current) => ({ ...current, [key]: value }))

  const open = async (path: string, line: TextSearchLine) => {
    const [start = 0, end = start] = line.matches[0] ?? []
    setOpened({ path, line: line.line })
    setOpenFailure(null)
    const failure = await openFile(
      session.id,
      path,
      {
        line: line.line,
        start: line.offset + start,
        end: line.offset + end,
      },
      folder,
    )
    if (failure !== undefined) setOpenFailure({ path, ...failure })
  }
  const toggle = (path: string) =>
    setFolded((current) => {
      const next = new Set(current)
      if (!next.delete(path)) next.add(path)
      return next
    })

  const found =
    result.kind === "found" ? result.found : result.kind === "searching" ? result.previous : null
  const scope = scopeOf(form)
  return (
    <Stack direction="column" gap={2} grow>
      <Stack direction="row" gap={1} align="center">
        <IconButton icon="arrow-left" label="Back to the files" size="sm" onClick={onBack} />
        <Stack direction="row" grow>
          <Text size="sm" tone="muted" weight="medium">
            Search
          </Text>
        </Stack>
        {found !== null && found.count > 0 && (
          <Text size="xs" tone="faint">
            {resultsSummary(found)}
          </Text>
        )}
      </Stack>
      <Stack direction="column" gap={1}>
        <SearchField
          key={focusRequest}
          label="Search in files"
          placeholder="Search"
          size="lg"
          autoFocus
          value={form.text}
          onChange={set("text")}
          onEscape={onBack}
          toggles={[
            { kind: "matchCase", pressed: form.matchCase, onChange: set("matchCase") },
            { kind: "wholeWord", pressed: form.wholeWord, onChange: set("wholeWord") },
            { kind: "regex", pressed: form.regex, onChange: set("regex") },
          ]}
          {...(result.kind === "invalid" && {
            invalid: `Not a valid regular expression: ${result.reason}.`,
          })}
        />
        <Disclosure
          defaultOpen={scope !== "" || form.ignored}
          summary={
            <Text size="xs" tone="faint">
              {scope === "" ? "Advanced options" : `Advanced options · ${scope}`}
            </Text>
          }
        >
          <Stack direction="column" gap={1}>
            <SearchField
              label="Files to include"
              placeholder="files to include"
              size="lg"
              magnifier={false}
              value={form.include}
              onChange={set("include")}
            />
            <SearchField
              label="Files to exclude"
              placeholder="files to exclude"
              size="lg"
              magnifier={false}
              value={form.exclude}
              onChange={set("exclude")}
            />
            <Switch label="Search ignored files" checked={form.ignored} onChange={set("ignored")} />
          </Stack>
        </Disclosure>
      </Stack>
      <OpenFailure
        failure={openFailure}
        open={async (path) => {
          if (opened?.path !== path) return
          const line = found?.files
            .find((file) => file.path === path)
            ?.lines.find((candidate) => candidate.line === opened.line)
          if (line !== undefined) await open(path, line)
        }}
      />
      {result.kind === "searching" && result.previous === null && (
        <EmptyMessage>Searching…</EmptyMessage>
      )}
      {result.kind === "deleted" && <EmptyMessage>{FOLDER_DELETED}</EmptyMessage>}
      {result.kind === "failed" && (
        <ErrorMessage
          message={result.failure.text}
          {...(result.failure.retryable && { onRetry: retry })}
        />
      )}
      {result.kind === "found" && result.found.count === 0 && (
        <EmptyMessage>{`No results for “${searched?.text ?? form.text}”.`}</EmptyMessage>
      )}
      {found !== null && found.count > 0 && (
        <TextSearchResults
          files={found.files}
          folded={folded}
          onToggle={toggle}
          onOpen={(path, line) => void open(path, line)}
          selected={opened}
        />
      )}
    </Stack>
  )
}
