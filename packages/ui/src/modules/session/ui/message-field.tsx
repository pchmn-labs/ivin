import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react"
import type {
  CompletionItem,
  CompletionSource,
  DraftImage,
  MessageFieldCompletion,
  MessageFieldProps,
} from "@ivin/plugin-api/ui"
import {
  type KeyboardEvent,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import {
  CompletionSheet,
  completionOptionId,
} from "../../../core/components/completion-sheet/completion-sheet.tsx"
import { hoveredImageAtom, imageViewerAtom } from "../../transcript/atoms/image-viewer.ts"
import { imageMarker } from "../../transcript/rules/message-parts.ts"
import { imageDataUrl } from "../../transcript/rules/image-url.ts"
import type { CardAnchor } from "../../transcript/ui/agent-command-card.tsx"
import { AgentCommandPreview } from "../../transcript/ui/agent-command-preview.tsx"
import { ImagePreview } from "../../transcript/ui/image-preview.tsx"
import { readImageFile } from "../adapters/read-image-file.ts"
import { pathForFile } from "../adapters/path-for-file.ts"
import { pickFiles } from "../adapters/pick-files.ts"
import { dropSummary } from "../rules/drop-summary.ts"
import { useAttachFiles } from "../hooks/use-attach-files.ts"
import { type FileRefusal, fileRefusal, fileRefusalMessage } from "../rules/file-refusal.ts"
import { type AttachedFile, attachedFileBlock } from "@ivin/contracts/attached-file"
import { shownCompletionContributionsAtom } from "../../plugin/atoms/contributions.ts"
import { openSessionOf } from "../atoms/open-sessions.ts"
import { registerQuoteField } from "../atoms/quote-in-draft.ts"
import { recallOf } from "../atoms/recall-message.ts"
import { useRepositoryFolders } from "../hooks/use-repository-folders.ts"
import { chosenWordEnd, completionWord, pickedText, wordKey } from "../rules/completion-word.ts"
import {
  base64Bytes,
  draftFiles,
  draftImages,
  draftPastes,
  nextImageNumber,
} from "../rules/draft.ts"
import { DEFAULT_MAX_IMAGE_BYTES, HARNESSES } from "../rules/harnesses.ts"
import {
  type ImageRefusal,
  imageRefusal,
  isImageMediaType,
  refusalMessage,
} from "../rules/image-refusal.ts"
import { showsRecalledMessage } from "../rules/recall.ts"
import { DraftImages } from "./draft-images.tsx"
import { DraftPastes } from "./draft-pastes.tsx"
import { DraftFiles } from "./draft-files.tsx"
import { useJumpToQuote } from "../../transcript/hooks/use-jump-to-quote.ts"
import { useOpenAttachedFile } from "../../transcript/ui/attached-file.tsx"
import { WorkingComets } from "./working-comets.tsx"
import { useOpenPastedText } from "../../transcript/ui/pasted-text.tsx"
import {
  type MessageEditorHandle,
  type MessagePiece,
  type PastedPart,
  MessageEditor,
  carriesFiles,
} from "./message-editor.tsx"
import { Icon } from "@ivin/kit"
import "./message-field.css"

// Images still being read, per session; module-level so a read outlives the composer it began in.
const readsInFlight = new Map<string, { count: number; highest: number }>()

const withMarkers = (text: string, markers: ReadonlyArray<string>) => {
  const joined = markers.join(" ")
  return text === "" || /\s$/.test(text) ? text + joined : `${text} ${joined}`
}

export function MessageField(props: MessageFieldProps) {
  const sources = useAtomValue(shownCompletionContributionsAtom)
  // Each source is a hook: a new key when plugins come or go keeps the hook order fixed per mount.
  return (
    <MessageFieldWithSources
      key={sources.map((source) => source.id).join(" ")}
      {...props}
      sources={sources.map((source) => source.use)}
    />
  )
}

function MessageFieldWithSources({
  ref,
  sessionId,
  draft,
  onDraftChange,
  onRefusal,
  label,
  placeholder,
  suggestion = null,
  footer,
  working = false,
  completion: completionProp,
  sources,
}: MessageFieldProps & { readonly sources: ReadonlyArray<CompletionSource> }) {
  const surface = useRef<HTMLDivElement>(null)
  const editor = useRef<MessageEditorHandle>(null)
  const [dragging, setDragging] = useState(false)
  const [draggedTypes, setDraggedTypes] = useState<ReadonlyArray<string>>([])
  const [preview, setPreview] = useState<{ image: DraftImage; anchor: HTMLElement } | null>(null)
  const [agentCommandAnchor, setAgentCommandAnchor] = useState<CardAnchor | null>(null)
  const [hoveredImage, setHoveredImage] = useAtom(hoveredImageAtom)
  const [hotPaste, setHotPaste] = useState<number | null>(null)
  const openPastedText = useOpenPastedText(sessionId)
  const jumpToQuote = useJumpToQuote(sessionId)
  const openViewer = useAtomSet(imageViewerAtom)
  const attachFiles = useAttachFiles()
  const openAttachedFile = useOpenAttachedFile(sessionId)
  const session = useAtomValue(openSessionOf(sessionId))
  const harness = session && HARNESSES[session.harness]
  // The session list may not have loaded yet: a 0 limit would refuse every image.
  const maxImageBytes = harness?.maxImageBytes ?? DEFAULT_MAX_IMAGE_BYTES

  const listId = useId()
  const [caret, setCaret] = useState<number | null>(null)
  // The word Escape closed the sheet on, until the word changes.
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const repositoryFolders = useRepositoryFolders(sessionId, session)
  // A recalled message keeps ↑ and ↓ for the list of sent messages, not for a completion sheet.
  const recalling = showsRecalledMessage(useAtomValue(recallOf(sessionId)), draft)
  const contributed = sources.map((useSource) =>
    useSource({ sessionId, draftText: draft.text, repositoryFolders }),
  )
  const completions: ReadonlyArray<MessageFieldCompletion> = [
    ...(completionProp === undefined ? [] : [completionProp].flat()),
    ...contributed.filter((candidate) => candidate !== undefined),
  ]
  const completion = completions.find(
    (candidate) =>
      completionWord(draft.text, caret, candidate.trigger, candidate.atStart ?? false) !== null,
  )
  const word = completion
    ? completionWord(draft.text, caret, completion.trigger, completion.atStart ?? false)
    : null
  const shownWord = word && wordKey(word.start, draft.text.slice(word.start, word.end))
  const open =
    !recalling &&
    completion !== undefined &&
    word !== null &&
    shownWord !== dismissed &&
    !completion.closedFor?.(word.query)
  const items = open ? completion.items(word.query) : []
  const message =
    items.length > 0 ? null : (completion?.message ?? completion?.empty(word?.query ?? ""))
  const [shownQuery, setShownQuery] = useState<string | null>(null)
  const query = open ? word.query : null
  if (query !== shownQuery) {
    setShownQuery(query)
    setActive(0)
  }
  const highlighted = Math.min(active, items.length - 1)
  const commandCompletion = completions.find((candidate) => candidate.atStart)
  const agentCommandEnd = commandCompletion ? chosenWordEnd(draft.text, commandCompletion) : null

  // The sheet docks above the field and must not cover the tab bar when the field sits high.
  useLayoutEffect(() => {
    const element = surface.current
    if (!open || !element) return
    const measure = () => {
      const top = element.closest(".iv-session-view")?.getBoundingClientRect().top ?? 0
      const room = Math.max(0, element.getBoundingClientRect().top - top - 8)
      element.style.setProperty("--iv-completion-room", `${room}px`)
    }
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [open])

  const opened = useEffectEvent(() => completion?.onOpen?.())
  useEffect(() => {
    if (open) opened()
  }, [open])

  const pick = (item: CompletionItem) => {
    if (!completion || !word || caret === null) return
    const keepOpen = item.replacement === undefined && (item.keepOpen ?? false)
    const replaced = item.replacement ?? `${completion.trigger}${item.insert ?? item.label}`
    const text = pickedText(word, replaced, draft.text, keepOpen)
    if (!keepOpen) setDismissed(wordKey(word.start, replaced))
    editor.current?.replaceAroundCaret(caret - word.start, word.end - caret, text)
  }

  const shownSuggestion =
    suggestion !== null && draft.text === "" && draft.images.length === 0 ? suggestion : null

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return
    const plain = !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey
    if (shownSuggestion !== null && plain && (event.key === "Tab" || event.key === "ArrowRight")) {
      event.preventDefault()
      editor.current?.replaceAroundCaret(0, 0, shownSuggestion)
      const element = surface.current
      if (!element) return
      element.removeAttribute("data-accepted")
      // Reading the layout restarts the animation when the attribute comes back.
      void element.offsetWidth
      element.setAttribute("data-accepted", "")
      return
    }
    if (!open) return
    if (event.key === "Escape") {
      event.preventDefault()
      setDismissed(shownWord)
      return
    }
    const current = items[highlighted]
    if (!plain || current === undefined) return
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      const step = event.key === "ArrowDown" ? 1 : -1
      setActive(Math.max(0, Math.min(items.length - 1, highlighted + step)))
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault()
      pick(current)
    }
  }

  const addFiles = async (files: ReadonlyArray<File>, at: Range | null) => {
    const refusedImages: Array<ImageRefusal> = []
    const images: Array<File> = []
    const refusedFiles: Array<FileRefusal> = []
    const others: Array<{ readonly name: string; readonly path: string }> = []
    for (const file of files) {
      const name = file.name || "A pasted file"
      if (isImageMediaType(file.type)) {
        const problem = imageRefusal(file, maxImageBytes)
        if (problem) refusedImages.push(problem)
        else images.push(file)
        continue
      }
      const path = pathForFile(file)
      const problem = fileRefusal(file)
      if (problem) refusedFiles.push({ name, reason: problem })
      else if (path === null) refusedFiles.push({ name, reason: "no-path" })
      else others.push({ name, path })
    }
    const report = () => {
      const messages = [
        refusedImages.length === 0
          ? null
          : refusalMessage(refusedImages, harness?.name ?? "the agent", maxImageBytes),
        fileRefusalMessage(refusedFiles),
      ].filter((message) => message !== null)
      onRefusal(messages.length === 0 ? null : messages.join(" "))
    }
    report()
    const attaching = async () => {
      if (others.length === 0) return
      const results = await attachFiles({ sessionId, paths: others.map(({ path }) => path) })
      const attached: Array<AttachedFile> = []
      results.forEach((result, i) => {
        const { name } = others[i]!
        if (result.kind === "attached") attached.push(result.file)
        else
          refusedFiles.push({ name, reason: result.kind === "refused" ? result.refusal : "failed" })
      })
      if (attached.length < results.length) report()
      if (attached.length === 0) return
      const handle = editor.current
      if (handle) handle.insertFiles(attached, at)
      else
        onDraftChange((current) => ({
          ...current,
          text: withMarkers(current.text, attached.map(attachedFileBlock)),
        }))
    }
    await Promise.all([addImageFiles(images, at), attaching()])
  }

  const addImageFiles = async (accepted: ReadonlyArray<File>, at: Range | null) => {
    if (accepted.length === 0) return
    const reading = readsInFlight.get(sessionId) ?? { count: 0, highest: 0 }
    let number = nextImageNumber(Math.max(session?.lastImageNumber ?? 0, reading.highest), draft)
    readsInFlight.set(sessionId, {
      count: reading.count + 1,
      highest: number + accepted.length - 1,
    })
    const contents = await Promise.all(accepted.map(readImageFile)).finally(() => {
      const left = readsInFlight.get(sessionId)!
      if (left.count === 1) readsInFlight.delete(sessionId)
      else readsInFlight.set(sessionId, { ...left, count: left.count - 1 })
    })
    const added: Array<DraftImage> = accepted.map((file, i) => ({
      id: crypto.randomUUID(),
      number: number++,
      mediaType: file.type as DraftImage["mediaType"],
      base64: contents[i] ?? "",
      name: file.name || "Pasted image",
    }))
    const handle = editor.current
    onDraftChange((current) => ({
      text: handle
        ? current.text
        : withMarkers(
            current.text,
            added.map((image) => imageMarker(image.number)),
          ),
      images: [...current.images, ...added],
    }))
    handle?.insertImages(added, at)
  }

  useImperativeHandle(ref, () => ({
    focus: () => editor.current?.focus(),
    caretOnLine: (line) => editor.current?.caretOnLine(line) ?? false,
    holds: (target) =>
      target instanceof Element &&
      surface.current?.contains(target) === true &&
      target.closest(".iv-message-editor") !== null,
    attachFiles: () => void pickFiles().then((files) => addFiles(files, null)),
  }))

  useEffect(
    () => registerQuoteField(sessionId, (quote) => editor.current?.insertQuote(quote) ?? false),
    [sessionId],
  )

  const dropFiles = useEffectEvent((files: ReadonlyArray<File>) => void addFiles(files, null))
  // Files dropped anywhere on the session's panel join the draft; the field places its own under the pointer.
  useEffect(() => {
    const panel = surface.current?.closest<HTMLElement>(".iv-session-view") ?? surface.current
    if (!panel) return
    // A code editor in the view sheet takes the files dropped on it into its text.
    const inEditor = (node: EventTarget | null) =>
      node instanceof Node &&
      (node instanceof Element ? node : node.parentElement)?.closest(".cm-editor") != null
    const withFiles = (event: DragEvent) =>
      event.dataTransfer !== null && carriesFiles(event.dataTransfer) && !inEditor(event.target)
    const enter = (event: DragEvent) => {
      if (!withFiles(event)) return
      setDragging(true)
      const items = [...event.dataTransfer!.items].filter((item) => item.kind === "file")
      setDraggedTypes(items.map((item) => item.type))
    }
    // Left for outside the panel, not for a child: a counter drifts when the transcript removes a row mid-drag.
    const leave = (event: DragEvent) => {
      const to = event.relatedTarget
      if (!(to instanceof Node) || !panel.contains(to) || inEditor(to)) setDragging(false)
    }
    const over = (event: DragEvent) => {
      if (withFiles(event)) event.preventDefault()
    }
    const reset = () => setDragging(false)
    const drop = (event: DragEvent) => {
      // A native listener runs before React's: the field's own drop handles what lands on it.
      const onField =
        event.target instanceof Element && event.target.closest(".iv-message-editor__field")
      if (!withFiles(event) || onField || event.defaultPrevented) return
      event.preventDefault()
      dropFiles([...event.dataTransfer!.files])
    }
    panel.addEventListener("dragenter", enter)
    panel.addEventListener("dragleave", leave)
    panel.addEventListener("dragover", over)
    panel.addEventListener("drop", reset, true)
    panel.addEventListener("drop", drop)
    return () => {
      panel.removeEventListener("dragenter", enter)
      panel.removeEventListener("dragleave", leave)
      panel.removeEventListener("dragover", over)
      panel.removeEventListener("drop", reset, true)
      panel.removeEventListener("drop", drop)
    }
  }, [])

  const pasteMessage = (parts: ReadonlyArray<PastedPart>, at: Range | null) => {
    const handle = editor.current
    if (!handle) return
    const reading = readsInFlight.get(sessionId) ?? { count: 0, highest: 0 }
    let number = nextImageNumber(Math.max(session?.lastImageNumber ?? 0, reading.highest), draft)
    const refused: Array<ImageRefusal> = []
    const added: Array<DraftImage> = []
    const pieces = parts.flatMap((part): Array<MessagePiece> => {
      if (part.type !== "image") return [part]
      const problem = imageRefusal(
        { name: "A pasted image", type: part.mediaType, size: base64Bytes(part.base64) },
        maxImageBytes,
      )
      if (problem) {
        refused.push(problem)
        return []
      }
      const image: DraftImage = {
        id: crypto.randomUUID(),
        number: number++,
        mediaType: part.mediaType,
        base64: part.base64,
        name: "Pasted image",
      }
      added.push(image)
      return [{ type: "image", image }]
    })
    onRefusal(
      refused.length === 0
        ? null
        : refusalMessage(refused, harness?.name ?? "the agent", maxImageBytes),
    )
    onDraftChange((current) => ({ ...current, images: [...current.images, ...added] }))
    handle.insertMessage(pieces, at)
  }

  const openDraftImage = (imageId: string) => openViewer({ sessionId, images: "draft", imageId })

  return (
    <div
      ref={surface}
      className="iv-message-field"
      data-dragging={dragging || undefined}
      data-completion={open || undefined}
    >
      {dragging && (
        <div className="iv-drop-sheet" role="status">
          <Icon name="upload" size={14} />
          Drop to attach {dropSummary(draggedTypes)}
        </div>
      )}
      {completion && (
        <CompletionSheet
          open={open}
          listId={listId}
          trigger={completion.trigger}
          title={completion.title}
          items={items}
          active={highlighted}
          message={message}
          footer={completion.footer}
          {...(completion.filters && { filters: completion.filters })}
          query={word?.query ?? ""}
          onHover={setActive}
          onPick={pick}
        />
      )}
      <DraftImages
        images={draftImages(draft)}
        onOpen={openDraftImage}
        onRemove={(number) => {
          onRefusal(null)
          editor.current?.removeImage(number)
        }}
      />
      <DraftPastes
        texts={draftPastes(draft)}
        hot={hotPaste}
        onHot={setHotPaste}
        onOpen={(text) => void openPastedText(text)}
        onRemove={(index) => editor.current?.removePaste(index)}
      />
      <DraftFiles
        files={draftFiles(draft)}
        onOpen={(file) => void openAttachedFile(file)}
        onRemove={(index) => editor.current?.removeFile(index)}
      />
      <MessageEditor
        ref={editor}
        label={label}
        placeholder={shownSuggestion ?? placeholder}
        {...(shownSuggestion !== null && {
          placeholderView: <PromptSuggestion key={shownSuggestion} text={shownSuggestion} />,
        })}
        value={draft.text}
        images={draft.images}
        hotImageId={hoveredImage}
        hotPaste={hotPaste}
        onHoverPaste={setHotPaste}
        onOpenPaste={(text) => void openPastedText(text)}
        onOpenQuote={(quote) => void jumpToQuote(quote)}
        onOpenFile={(file) => void openAttachedFile(file)}
        agentCommandEnd={agentCommandEnd}
        onHoverAgentCommand={setAgentCommandAnchor}
        onChange={(next) => onDraftChange((current) => ({ ...current, text: next }))}
        onFiles={(files, at) => void addFiles(files, at)}
        onPasteMessage={pasteMessage}
        onOpenImage={openDraftImage}
        onCaret={setCaret}
        onKeyDown={onKeyDown}
        combobox={
          open
            ? {
                listId,
                activeId: items.length > 0 ? completionOptionId(listId, highlighted) : null,
              }
            : null
        }
        onHoverImage={(imageId, anchor) => {
          setHoveredImage(imageId)
          const image = draft.images.find((candidate) => candidate.id === imageId)
          setPreview(image && anchor ? { image, anchor } : null)
        }}
      />
      {agentCommandAnchor && commandCompletion && agentCommandEnd !== null && (
        <AgentCommandHover
          anchor={agentCommandAnchor}
          completion={commandCompletion}
          name={draft.text.slice(0, agentCommandEnd)}
        />
      )}
      {preview && (
        <ImagePreview
          anchor={preview.anchor}
          number={preview.image.number}
          src={imageDataUrl(preview.image)}
        />
      )}
      {footer}
      <WorkingComets working={working} />
    </div>
  )
}

function PromptSuggestion({ text }: { readonly text: string }) {
  return (
    <span className="iv-prompt-suggestion">
      {text.split(" ").map((word, index) => (
        <span key={index} className="iv-prompt-suggestion__word">
          {word}{" "}
        </span>
      ))}
      <kbd className="iv-prompt-suggestion__key">Tab</kbd>
    </span>
  )
}

function AgentCommandHover({
  anchor,
  completion,
  name,
}: {
  anchor: CardAnchor
  completion: MessageFieldCompletion
  name: string
}) {
  const label = name.slice(completion.trigger.length)
  const item = completion.items(label).find((candidate) => candidate.label === label)
  if (!item) return null
  return (
    <AgentCommandPreview
      anchor={anchor}
      name={name}
      argumentHint={item.detail ?? null}
      description={item.description ?? ""}
      tag={item.tag ?? ""}
    />
  )
}
