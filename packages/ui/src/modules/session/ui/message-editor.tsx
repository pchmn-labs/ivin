import {
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react"
import type { CardAnchor } from "../../transcript/ui/agent-command-card.tsx"
import { innerOf } from "@ivin/kit"
import quoteGlyph from "@phosphor-icons/core/assets/regular/quotes.svg?raw"
import file from "@phosphor-icons/core/assets/regular/file.svg?raw"
import { imageDataUrl } from "../../transcript/rules/image-url.ts"
import { escapeHtml, imageMarker, messageParts } from "../../transcript/rules/message-parts.ts"
import { isImageMediaType } from "../rules/image-refusal.ts"
import { splitBlocks } from "@ivin/contracts/message-block"
import { isBigPaste, pastedBlock } from "@ivin/contracts/pasted-text"
import { type QuotedText, quotedBlock } from "@ivin/contracts/quoted-text"
import {
  type AttachedFile,
  attachedFileBlock,
  attachedFileName,
} from "@ivin/contracts/attached-file"
import { pastedLabel } from "../../transcript/rules/pasted-text.ts"
import { quoteExcerpt } from "../../transcript/rules/quoted-text.ts"
import type { DraftImage } from "@ivin/plugin-api/ui"
import type { ImageMediaType } from "@ivin/contracts/transcript"
import { useAtomValue } from "@effect/atom-react"
import { fileIconsAtom } from "../../plugin/atoms/contributions.ts"
import { fileIconOf } from "../../plugin/rules/file-icon.ts"
import { staticNode } from "./static-node.ts"
import "../../transcript/ui/image-marker.css"
import "../../transcript/ui/attached-file.css"
import "../../transcript/ui/pasted-text.css"
import "../../transcript/ui/quoted-text.css"
import "./message-editor.css"

export interface MessageEditorHandle {
  // At `at` when it is still in the field, else at the caret, else at the end.
  readonly insertImages: (images: ReadonlyArray<DraftImage>, at: Range | null) => void
  // Text runs and images in order, as a copied message holds them.
  readonly insertMessage: (pieces: ReadonlyArray<MessagePiece>, at: Range | null) => void
  readonly removeImage: (number: number) => void
  readonly removePaste: (index: number) => void
  readonly insertFiles: (files: ReadonlyArray<AttachedFile>, at: Range | null) => void
  readonly removeFile: (index: number) => void
  // On a line of its own where the caret was last, and the caret on the line below; false when the
  // field refuses the focus.
  readonly insertQuote: (quote: QuotedText) => boolean
  readonly focus: () => void
  // Whether the focused field's caret is on its first or last line as drawn, wrapped lines counting.
  readonly caretOnLine: (line: "first" | "last") => boolean
  // Replaces the characters from `before` behind the caret to `after` past it, on the undo stack.
  readonly replaceAroundCaret: (before: number, after: number, text: string) => void
}

export interface EditorCombobox {
  readonly listId: string
  readonly activeId: string | null
}

export interface MessageEditorProps {
  readonly ref?: Ref<MessageEditorHandle>
  readonly value: string
  // Every image a marker of `value` may name.
  readonly images: ReadonlyArray<DraftImage>
  readonly label: string
  readonly placeholder: string
  // Drawn in place of `placeholder`, which stays the field's accessible placeholder.
  readonly placeholderView?: ReactNode
  readonly hotImageId: string | null
  readonly hotPaste: number | null
  readonly agentCommandEnd: number | null
  readonly onHoverAgentCommand?: (anchor: CardAnchor | null) => void
  readonly onChange: (text: string) => void
  // Files pasted or dropped on the field, images or not.
  readonly onFiles: (files: ReadonlyArray<File>, at: Range | null) => void
  readonly onPasteMessage: (parts: ReadonlyArray<PastedPart>, at: Range | null) => void
  readonly onOpenImage: (imageId: string) => void
  readonly onOpenPaste: (text: string) => void
  readonly onOpenQuote: (quote: QuotedText) => void
  readonly onOpenFile: (file: AttachedFile) => void
  readonly onHoverPaste: (index: number | null) => void
  readonly onHoverImage: (imageId: string | null, anchor: HTMLElement | null) => void
  // Where the caret is in `value`, or null while the field has no focus.
  readonly onCaret?: (caret: number | null) => void
  // Runs before the field's own keys; preventing the default keeps the key from them.
  readonly onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void
  // The list the field's keys move through, while it shows.
  readonly combobox?: EditorCombobox | null
}

const markerElement = (image: DraftImage) => {
  const marker = document.createElement("span")
  marker.className = "iv-image-marker"
  marker.contentEditable = "false"
  marker.dataset.imageId = image.id
  marker.dataset.number = String(image.number)
  marker.setAttribute("role", "img")
  marker.setAttribute("aria-label", `Image #${image.number}`)
  const frame = document.createElement("span")
  frame.className = "iv-image-marker__image"
  const picture = document.createElement("img")
  picture.src = imageDataUrl(image)
  picture.alt = ""
  frame.append(picture)
  marker.append(frame, `#${image.number}`)
  return marker
}

const pasteMarkerElement = (text: string) => {
  const marker = document.createElement("span")
  marker.className = "iv-paste-marker"
  marker.contentEditable = "false"
  marker.dataset.paste = text
  marker.setAttribute("role", "img")
  marker.setAttribute("aria-label", pastedLabel(text))
  marker.append(fileIcon(), pastedLabel(text))
  return marker
}

const quoteMarkerElement = (quote: QuotedText) => {
  const excerpt = quoteExcerpt(quote)
  const marker = document.createElement("span")
  marker.className = "iv-quote-marker"
  marker.contentEditable = "false"
  marker.dataset.quote = quotedBlock(quote)
  marker.title = quote.text
  marker.setAttribute("role", "img")
  marker.setAttribute("aria-label", `Quote: ${excerpt}`)
  const text = document.createElement("span")
  text.className = "iv-quote-marker__text"
  text.append(excerpt)
  marker.append(glyph(quoteGlyph), text)
  return marker
}

const fileIcon = () => glyph(file)

const glyph = (svg: string) => {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  icon.setAttribute("viewBox", "0 0 256 256")
  icon.setAttribute("fill", "currentColor")
  icon.setAttribute("width", "12")
  icon.setAttribute("height", "12")
  icon.innerHTML = innerOf(svg)
  return icon
}

type FileMarkerIcon = (name: string) => Node | null

const fileMarkerElement = (attached: AttachedFile, iconOf: FileMarkerIcon) => {
  const marker = document.createElement("span")
  marker.className = "iv-file-marker"
  marker.contentEditable = "false"
  marker.dataset.file = attached.path
  marker.dataset.bytes = String(attached.bytes)
  marker.setAttribute("role", "img")
  marker.setAttribute("aria-label", `File ${attachedFileName(attached.path)}`)
  const name = attachedFileName(attached.path)
  const icon = document.createElement("span")
  icon.className = "iv-file-chip__icon"
  icon.append(iconOf(name) ?? fileIcon())
  marker.append(icon, name)
  return marker
}

const fileOfMarker = (marker: HTMLElement): AttachedFile => ({
  path: marker.dataset.file ?? "",
  bytes: Number(marker.dataset.bytes),
})

// Highlights style text without touching the DOM, so the caret and the undo stack stay put.
const agentCommandHighlight = typeof Highlight === "undefined" ? null : new Highlight()
if (agentCommandHighlight) CSS.highlights.set("iv-agent-command", agentCommandHighlight)

const rangeOfStart = (field: HTMLElement, length: number): Range | null => {
  const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let left = length
  for (let node = walker.nextNode(); node && left > 0; node = walker.nextNode()) {
    const size = node.nodeValue?.length ?? 0
    if (left === length) range.setStart(node, 0)
    if (size >= left) {
      range.setEnd(node, left)
      return range
    }
    left -= size
  }
  return null
}

const textHtml = (text: string) => escapeHtml(text).replace(/\n/g, "<br>")

export type PastedPart =
  | { readonly type: "text" | "paste"; readonly text: string }
  | { readonly type: "image"; readonly mediaType: ImageMediaType; readonly base64: string }

export type MessagePiece =
  | { readonly type: "text" | "paste"; readonly text: string }
  | { readonly type: "image"; readonly image: DraftImage }
  | { readonly type: "file"; readonly file: AttachedFile }

// `copiedHtml` writes each image's marker as its alt text, which the clipboard keeps.
const COPIED_IMAGE_ALT = /^\[Image #\d+\]$/
const DATA_URL = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/

const copiedImage = (element: HTMLImageElement) => {
  const data = DATA_URL.exec(element.getAttribute("src") ?? "")
  if (!COPIED_IMAGE_ALT.test(element.alt) || !data || !isImageMediaType(data[1]!)) return null
  return { type: "image" as const, mediaType: data[1], base64: data[2]! }
}

// Null for HTML that holds no image a copied message wrote: it pastes as its plain text.
const pastedMessage = (html: string): ReadonlyArray<PastedPart> | null => {
  if (!html.includes("data:image/")) return null
  const body = new DOMParser().parseFromString(html, "text/html").body
  if (![...body.querySelectorAll("img")].some((image) => copiedImage(image) !== null)) return null
  const parts: Array<PastedPart> = []
  let text = ""
  const push = (part: PastedPart) => {
    if (text !== "") parts.push({ type: "text", text })
    text = ""
    parts.push(part)
  }
  const walk = (node: Node) =>
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) text += (child.nodeValue ?? "").replace(/[\r\n]/g, "")
      else if (child.nodeName === "BR") text += "\n"
      else if (child.nodeName === "PRE") push({ type: "paste", text: child.textContent ?? "" })
      else if (child instanceof HTMLImageElement) {
        const image = copiedImage(child)
        if (image) push(image)
      } else walk(child)
    })
  walk(body)
  if (text !== "") parts.push({ type: "text", text })
  return parts
}

export const carriesFiles = (data: DataTransfer) => data.types.includes("Files")

const markerOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>(".iv-image-marker") : null

const pasteMarkerOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>(".iv-paste-marker") : null

const quoteOfMarker = (target: EventTarget | null): QuotedText | null => {
  const marker = target instanceof Element ? target.closest<HTMLElement>(".iv-quote-marker") : null
  const [block] = splitBlocks(marker?.dataset.quote ?? "")
  return block?.type === "quote" ? block.quote : null
}

const fileMarkerOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>(".iv-file-marker") : null

const fill = (
  field: HTMLElement,
  text: string,
  images: ReadonlyArray<DraftImage>,
  iconOf: FileMarkerIcon,
) => {
  const content = document.createDocumentFragment()
  for (const part of messageParts(text, images)) {
    if (part.type === "image") {
      content.append(markerElement(part.image))
      continue
    }
    if (part.type === "paste") {
      content.append(pasteMarkerElement(part.text))
      continue
    }
    if (part.type === "quote") {
      content.append(quoteMarkerElement(part.quote))
      continue
    }
    if (part.type === "file") {
      content.append(fileMarkerElement(part.file, iconOf))
      continue
    }
    part.text.split("\n").forEach((line, i) => {
      if (i > 0) content.append(document.createElement("br"))
      if (line !== "") content.append(line)
    })
  }
  // A last empty line shows only with a second <br>.
  if (text.endsWith("\n")) content.append(document.createElement("br"))
  field.replaceChildren(content)
}

// Lines typed after Enter come as divs, and the field may end with a <br> that is no line.
const serialize = (node: Node, root: Node): string => {
  let text = ""
  node.childNodes.forEach((child, i) => {
    if (child.nodeType === Node.TEXT_NODE) text += (child.nodeValue ?? "").replace(/ /g, " ")
    else if (child instanceof HTMLElement && child.dataset.number !== undefined)
      text += imageMarker(Number(child.dataset.number))
    else if (child instanceof HTMLElement && child.dataset.paste !== undefined)
      text += pastedBlock(child.dataset.paste)
    else if (child instanceof HTMLElement && child.dataset.quote !== undefined)
      text += child.dataset.quote
    else if (child instanceof HTMLElement && child.dataset.file !== undefined)
      text += attachedFileBlock(fileOfMarker(child))
    else if (child.nodeName === "BR")
      text += node === root && i === node.childNodes.length - 1 ? "" : "\n"
    else if (child.nodeName === "DIV" || child.nodeName === "P")
      text += (text === "" || text.endsWith("\n") ? "" : "\n") + serialize(child, root)
    else text += serialize(child, root)
  })
  return text
}

const charAround = (range: Range, side: "before" | "after") => {
  const node = side === "before" ? range.startContainer : range.endContainer
  const offset = side === "before" ? range.startOffset : range.endOffset
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.nodeValue ?? ""
    return side === "before" ? text.slice(offset - 1, offset) : text.slice(offset, offset + 1)
  }
  const neighbour = node.childNodes[side === "before" ? offset - 1 : offset]
  if (!neighbour) return ""
  if (neighbour.nodeName === "BR") return "\n"
  const text = neighbour.textContent ?? ""
  return side === "before" ? text.slice(-1) : text.slice(0, 1)
}

const startsLine = (range: Range) => {
  const { startContainer: node, startOffset } = range
  // After a marker, Chrome puts the caret at the start of the next text.
  if (node.nodeType === Node.TEXT_NODE && startOffset === 0)
    return node.previousSibling === null || node.previousSibling.nodeName === "BR"
  return /^\n?$/.test(charAround(range, "before"))
}

const holdsContent = (range: Range) =>
  [...range.cloneContents().childNodes].some(
    (node) => node.nodeType !== Node.TEXT_NODE || node.nodeValue !== "",
  )

const contentsEnd = (element: HTMLElement) => {
  const end = document.createRange()
  end.selectNodeContents(element)
  end.collapse(false)
  return end
}

const select = (range: Range) => {
  const selection = getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

export function MessageEditor({
  ref,
  value,
  images,
  label,
  placeholder,
  placeholderView,
  hotImageId,
  hotPaste,
  agentCommandEnd,
  onHoverAgentCommand,
  onChange,
  onFiles,
  onPasteMessage,
  onOpenImage,
  onOpenPaste,
  onOpenQuote,
  onOpenFile,
  onHoverPaste,
  onHoverImage,
  onCaret,
  onKeyDown,
  combobox,
}: MessageEditorProps) {
  const field = useRef<HTMLDivElement>(null)
  // What the field holds, so a value it emitted itself does not redraw it under the caret.
  const shown = useRef<string | null>(null)
  const hoveringAgentCommand = useRef(false)
  // Selecting text in the transcript takes the page's selection from the field.
  const lastCaret = useRef<Range | null>(null)
  const fileIcons = useAtomValue(fileIconsAtom)
  const iconOf = (name: string) =>
    staticNode(fileIconOf(fileIcons, { name, folder: false, open: false }))

  // The icon theme loads after the first draw: markers drawn before it take their icon now.
  useEffect(() => {
    field.current?.querySelectorAll<HTMLElement>(".iv-file-marker").forEach((marker) => {
      const icon = iconOf(attachedFileName(fileOfMarker(marker).path))
      if (icon) marker.querySelector(".iv-file-chip__icon")?.replaceChildren(icon)
    })
  }, [fileIcons])

  useLayoutEffect(() => {
    if (!field.current || value === shown.current) return
    const focused = document.activeElement === field.current
    fill(field.current, value, images, iconOf)
    shown.current = value
    lastCaret.current = null
    if (!focused) return
    select(contentsEnd(field.current))
  }, [value, images])

  useEffect(() => {
    field.current?.querySelectorAll<HTMLElement>(".iv-image-marker").forEach((marker) => {
      marker.toggleAttribute("data-hot", marker.dataset.imageId === hotImageId)
    })
  }, [hotImageId, value])

  useEffect(() => {
    field.current?.querySelectorAll<HTMLElement>(".iv-paste-marker").forEach((marker, index) => {
      marker.toggleAttribute("data-hot", index === hotPaste)
    })
  }, [hotPaste, value])

  useLayoutEffect(() => {
    // The hovered range points at nodes the redraw may have removed.
    if (hoveringAgentCommand.current) onHoverAgentCommand?.(null)
    hoveringAgentCommand.current = false
    if (!agentCommandHighlight || !field.current || agentCommandEnd === null) return
    const range = rangeOfStart(field.current, agentCommandEnd)
    if (!range) return
    agentCommandHighlight.add(range)
    return () => void agentCommandHighlight.delete(range)
  }, [agentCommandEnd, value, images, onHoverAgentCommand])

  const emit = () => {
    if (!field.current) return
    const text = serialize(field.current, field.current)
    shown.current = text
    onChange(text)
  }

  const caret = (): Range | null => {
    const selection = getSelection()
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null
    return range && field.current?.contains(range.startContainer) ? range.cloneRange() : null
  }

  useEffect(() => {
    const keep = () => {
      lastCaret.current = caret() ?? lastCaret.current
    }
    document.addEventListener("selectionchange", keep)
    return () => document.removeEventListener("selectionchange", keep)
  }, [])

  const caretOffset = (): number | null => {
    const element = field.current
    const range = caret()
    if (!element || !range || document.activeElement !== element) return null
    const head = document.createRange()
    head.selectNodeContents(element)
    head.setEnd(range.startContainer, range.startOffset)
    const before = head.cloneContents()
    return serialize(before, before).length
  }

  useEffect(() => {
    if (!onCaret) return
    const report = () => onCaret(caretOffset())
    document.addEventListener("selectionchange", report)
    return () => document.removeEventListener("selectionchange", report)
  })

  // `spaced` sets the markers apart from each other and their neighbours.
  const insertPieces = (
    pieces: ReadonlyArray<string | HTMLElement>,
    at: Range | null,
    spaced: boolean,
  ) => {
    const element = field.current
    if (!element || pieces.length === 0) return
    element.focus()
    const range =
      (at && element.contains(at.startContainer) ? at : null) ?? caret() ?? contentsEnd(element)
    select(range)
    const lead = !spaced || /^$|\s/.test(charAround(range, "before")) ? "" : " "
    const trail = !spaced || /^[\s ]/.test(charAround(range, "after")) ? "" : "&nbsp;"
    const html = pieces
      .map((piece) => {
        if (typeof piece === "string") return textHtml(piece)
        piece.dataset.inserted = ""
        return piece.outerHTML
      })
      .join(spaced ? " " : "")
    // execCommand keeps the insertion on the field's undo stack.
    document.execCommand("insertHTML", false, lead + html + trail)
    // Chrome leaves the caret inside the text after a non-editable element.
    const inserted = [...element.querySelectorAll<HTMLElement>("[data-inserted]")]
    inserted.forEach((marker) => delete marker.dataset.inserted)
    const last = inserted.at(-1)
    if (last && typeof pieces.at(-1) !== "string") {
      const after = document.createRange()
      const next = last.nextSibling
      if (next?.nodeType === Node.TEXT_NODE && /^[\s ]/.test(next.nodeValue ?? ""))
        after.setStart(next, 1)
      else after.setStartAfter(last)
      after.collapse(true)
      select(after)
    }
    emit()
  }

  const removeMarker = (selector: string, index: number) => {
    const element = field.current
    const marker = element?.querySelectorAll<HTMLElement>(selector)[index]
    if (!element || !marker) return
    element.focus()
    const range = document.createRange()
    range.selectNode(marker)
    const next = marker.nextSibling
    if (next?.nodeType === Node.TEXT_NODE && /^[ \u00a0]/.test(next.nodeValue ?? ""))
      range.setEnd(next, 1)
    select(range)
    document.execCommand("delete")
    emit()
  }

  useImperativeHandle(ref, () => ({
    insertImages: (added, at) => insertPieces(added.map(markerElement), at, true),
    insertMessage: (pieces, at) =>
      insertPieces(
        pieces.map((piece) =>
          piece.type === "image"
            ? markerElement(piece.image)
            : piece.type === "paste"
              ? pasteMarkerElement(piece.text)
              : piece.type === "file"
                ? fileMarkerElement(piece.file, iconOf)
                : piece.text,
        ),
        at,
        false,
      ),
    insertFiles: (added, at) =>
      insertPieces(
        added.map((attached) => fileMarkerElement(attached, iconOf)),
        at,
        true,
      ),
    removeFile: (index) => removeMarker(".iv-file-marker", index),
    removePaste: (index) => removeMarker(".iv-paste-marker", index),
    removeImage: (number) => {
      const element = field.current
      if (!element) return
      element.focus()
      element.querySelectorAll(`.iv-image-marker[data-number="${number}"]`).forEach((marker) => {
        const range = document.createRange()
        range.selectNode(marker)
        const next = marker.nextSibling
        if (next?.nodeType === Node.TEXT_NODE && /^[  ]/.test(next.nodeValue ?? ""))
          range.setEnd(next, 1)
        select(range)
        document.execCommand("delete")
      })
      emit()
    },
    replaceAroundCaret: (before, after, text) => {
      const selection = getSelection()
      if (!field.current || !selection || !caret()) return
      selection.collapseToStart()
      for (let i = 0; i < before; i++) selection.modify("move", "backward", "character")
      for (let i = 0; i < before + after; i++) selection.modify("extend", "forward", "character")
      document.execCommand("insertText", false, text)
      emit()
    },
    caretOnLine: (line) => {
      const element = field.current
      const range = caret()
      if (!element || !range || !range.collapsed || document.activeElement !== element) return false
      const offset = caretOffset() ?? 0
      const text = shown.current ?? ""
      const breaks = (part: string) =>
        splitBlocks(part).some((piece) => piece.type === "text" && piece.text.includes("\n"))
      if (breaks(line === "first" ? text.slice(0, offset) : text.slice(offset))) return false
      const rect = range.getClientRects()[0]
      // A caret on an empty line draws no rectangle; no newline on its side then settles it.
      if (!rect) return true
      const box = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      const half = (parseFloat(style.lineHeight) || rect.height) / 2
      const top = box.top + element.clientTop + parseFloat(style.paddingTop) - element.scrollTop
      const bottom =
        box.top +
        element.clientTop -
        element.scrollTop +
        element.scrollHeight -
        parseFloat(style.paddingBottom)
      return line === "first" ? rect.top < top + half : rect.bottom > bottom - half
    },
    insertQuote: (quote) => {
      const element = field.current
      if (!element) return false
      const at = caret() ?? lastCaret.current
      element.focus()
      if (document.activeElement !== element) return false
      const range = at && element.contains(at.startContainer) ? at : contentsEnd(element)
      range.collapse(false)
      select(range)
      const tail = range.cloneRange()
      tail.setEnd(element, element.childNodes.length)
      const last = !holdsContent(tail)
      const marker = quoteMarkerElement(quote)
      marker.dataset.inserted = ""
      // One command, so one undo removes the quote; a last empty line shows only with a second <br>.
      const html = `${startsLine(range) ? "" : "<br>"}${marker.outerHTML}<br>${last ? "<br>" : ""}`
      document.execCommand("insertHTML", false, html)
      const inserted = element.querySelector<HTMLElement>("[data-inserted]")
      if (inserted) {
        delete inserted.dataset.inserted
        const below = document.createRange()
        below.setStartAfter(inserted.nextSibling ?? inserted)
        select(below)
      }
      emit()
      return true
    },
    focus: () => {
      const element = field.current
      if (!element) return
      element.focus()
      // An inert field refuses the focus; moving the selection would then drop the user's.
      if (document.activeElement !== element) return
      select(contentsEnd(element))
    },
  }))

  useEffect(() => {
    const element = field.current
    if (!element) return
    // Enter that no keybinding took starts a new line, never a paragraph.
    const onBeforeInput = (event: InputEvent) => {
      if (event.inputType !== "insertParagraph") return
      event.preventDefault()
      document.execCommand("insertLineBreak")
    }
    element.addEventListener("beforeinput", onBeforeInput)
    return () => element.removeEventListener("beforeinput", onBeforeInput)
  }, [])

  return (
    <div className="iv-message-editor">
      {value === "" && (
        <span className="iv-message-editor__placeholder" aria-hidden="true">
          {placeholderView ?? placeholder}
        </span>
      )}
      <div
        ref={field}
        className="iv-message-editor__field"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        aria-placeholder={placeholder}
        {...(combobox && {
          "aria-controls": combobox.listId,
          "aria-autocomplete": "list" as const,
          ...(combobox.activeId !== null && { "aria-activedescendant": combobox.activeId }),
        })}
        onInput={emit}
        onBlur={() => onCaret?.(null)}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          if (event.defaultPrevented) return
          if (event.key === "Enter" && event.shiftKey && !event.metaKey && !event.ctrlKey) {
            event.preventDefault()
            document.execCommand("insertLineBreak")
          }
        }}
        onPaste={(event) => {
          event.preventDefault()
          const files = [...event.clipboardData.files]
          if (files.length > 0) return onFiles(files, caret())
          const message = pastedMessage(event.clipboardData.getData("text/html"))
          if (message) return onPasteMessage(message, caret())
          const text = event.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n")
          if (isBigPaste(text)) insertPieces([pasteMarkerElement(text)], caret(), true)
          else document.execCommand("insertText", false, text)
        }}
        onDragOver={(event) => {
          if (carriesFiles(event.dataTransfer)) event.preventDefault()
        }}
        onDrop={(event) => {
          if (!carriesFiles(event.dataTransfer)) return
          event.preventDefault()
          event.stopPropagation()
          // The file lands where the caret would go under the pointer.
          const at = document.caretRangeFromPoint?.(event.clientX, event.clientY) ?? null
          onFiles([...event.dataTransfer.files], at)
        }}
        onClick={(event) => {
          const marker = markerOf(event.target)
          if (marker?.dataset.imageId) onOpenImage(marker.dataset.imageId)
          const paste = pasteMarkerOf(event.target)
          if (paste?.dataset.paste !== undefined) onOpenPaste(paste.dataset.paste)
          const quote = quoteOfMarker(event.target)
          if (quote) onOpenQuote(quote)
          const attached = fileMarkerOf(event.target)
          if (attached) onOpenFile(fileOfMarker(attached))
        }}
        onMouseMove={(event) => {
          if (!onHoverAgentCommand) return
          const range =
            agentCommandEnd !== null && field.current
              ? rangeOfStart(field.current, agentCommandEnd)
              : null
          const over = [...(range?.getClientRects() ?? [])].some(
            (rect) =>
              event.clientX >= rect.left &&
              event.clientX <= rect.right &&
              event.clientY >= rect.top &&
              event.clientY <= rect.bottom,
          )
          if (over === hoveringAgentCommand.current) return
          hoveringAgentCommand.current = over
          onHoverAgentCommand(range && over ? range : null)
        }}
        onMouseOver={(event) => {
          const marker = markerOf(event.target)
          onHoverImage(marker?.dataset.imageId ?? null, marker)
          const paste = pasteMarkerOf(event.target)
          onHoverPaste(
            paste && field.current
              ? [...field.current.querySelectorAll(".iv-paste-marker")].indexOf(paste)
              : null,
          )
        }}
        onMouseLeave={() => {
          onHoverImage(null, null)
          onHoverPaste(null)
          if (hoveringAgentCommand.current) onHoverAgentCommand?.(null)
          hoveringAgentCommand.current = false
        }}
      />
    </div>
  )
}
