import { useAtomSet } from "@effect/atom-react"
import type { MarkdownProps } from "@ivin/plugin-api/ui"
import { useAtomValue } from "@effect/atom-react"
import { AsyncResult } from "effect/reactivity"
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type MouseEvent,
} from "react"
import { defaultUrlTransform, type ExtraProps } from "react-markdown"
import { ErrorMessage } from "@ivin/kit"
import {
  Markdown,
  useInCodeBlock,
  type MarkdownLinkRendering,
  type MarkdownTextReferences,
} from "../../../core/components/markdown/markdown.tsx"
import { agentCommandsOf } from "../../session/atoms/list-agent-commands.ts"
import { textReferencePatternsAtom } from "../../plugin/atoms/contributions.ts"
import { MarkdownTextReference, ReferenceSession } from "../../transcript/ui/text-reference.tsx"
import { imageViewerAtom } from "../../transcript/atoms/image-viewer.ts"
import { useCheckedFiles } from "../hooks/use-checked-files.ts"
import { useListedFiles } from "../hooks/use-listed-files.ts"
import { useOpenFileLink } from "../hooks/use-open-file-link.ts"
import { chipLabels, linesText } from "../rules/file-chip-label.ts"
import {
  fileLink,
  hasFileScheme,
  inlineCodeTarget,
  outsideFileShaped,
  pathsToCheckAmong,
  type InlineCodeTarget,
  type LineRange,
} from "../rules/file-link.ts"
import { extendBlockTargets, NO_BLOCK_TARGETS } from "../rules/link-targets.ts"
import { useCopyAsWritten } from "./copy-as-written.ts"
import { FileChipContent, useFileIcons, type FileIcons } from "./file-chip.tsx"
import "./session-markdown.css"

interface Chip {
  readonly path: string
  readonly lines: LineRange | undefined
  readonly label: string
}

interface Links {
  readonly targetOf: (code: string) => InlineCodeTarget
  // Answers true when it handled the link, so the browser does not follow it.
  readonly openLink: (href: string) => boolean
  readonly revealFolder: (path: string) => void
  readonly openImage: (src: string, alt: string) => void
  readonly chipOf: (target: string) => Chip | null
  readonly fileIcons: FileIcons
}

const LinksContext = createContext<Links>({
  targetOf: () => ({ kind: "code" }),
  openLink: () => false,
  revealFolder: () => {},
  openImage: () => {},
  chipOf: () => null,
  fileIcons: [],
})
const InLink = createContext(false)

function TextChip({
  chip,
  href,
  copy,
  onOpen,
}: {
  chip: Chip
  href: string
  copy: string
  onOpen: (event: MouseEvent) => void
}) {
  const { fileIcons } = useContext(LinksContext)
  return (
    <a
      className="iv-path-chip"
      data-in="text"
      data-copy={copy}
      href={href}
      title={chip.path + linesText(chip.lines)}
      onClick={onOpen}
      onAuxClick={(event) => event.button === 1 && onOpen(event)}
    >
      <FileChipContent icons={fileIcons} {...chip} />
    </a>
  )
}

function SessionLink({ href = "", node: _node, ...rest }: ComponentProps<"a"> & ExtraProps) {
  const { openLink, chipOf } = useContext(LinksContext)
  const follow = (event: MouseEvent) => {
    if (openLink(href)) event.preventDefault()
  }
  const chip = rest.children === href ? chipOf(href) : null
  if (chip) return <TextChip chip={chip} href={href} copy={href} onOpen={follow} />
  return (
    <InLink.Provider value={true}>
      <a
        {...rest}
        href={href}
        onClick={follow}
        onAuxClick={(event) => event.button === 1 && follow(event)}
      />
    </InLink.Provider>
  )
}

function SessionInlineCode({ node: _node, ...props }: ComponentProps<"code"> & ExtraProps) {
  const { targetOf, openLink, revealFolder, chipOf } = useContext(LinksContext)
  const inLink = useContext(InLink)
  const inBlock = useInCodeBlock()
  const text = typeof props.children === "string" ? props.children : null
  const target = inLink || inBlock || text === null ? null : targetOf(text)
  if (target?.kind === "web") {
    return (
      <a className="iv-session-markdown__path" href={target.url}>
        <code {...props} />
      </a>
    )
  }
  if (text === null || (target?.kind !== "file" && target?.kind !== "folder"))
    return <code {...props} />
  const follow = (event: MouseEvent) => {
    event.preventDefault()
    if (target.kind === "folder") revealFolder(target.path)
    else openLink(text)
  }
  const chip = target.kind === "file" ? chipOf(text) : null
  if (chip) return <TextChip chip={chip} href={text} copy={`\`${text}\``} onOpen={follow} />
  return (
    <a
      className="iv-session-markdown__path"
      href={text}
      onClick={follow}
      onAuxClick={(event) => event.button === 1 && follow(event)}
    >
      <code {...props} />
    </a>
  )
}

function SessionImage({ node: _node, src, alt = "", ...rest }: ComponentProps<"img"> & ExtraProps) {
  const { openImage } = useContext(LinksContext)
  const inLink = useContext(InLink)
  // The window's content policy blocks images from the web, so their address shows as a link.
  if (typeof src === "string" && /^https?:/i.test(src)) {
    const label = alt === "" ? src : alt
    return inLink ? <>{label}</> : <a href={src}>{label}</a>
  }
  const image = <img {...rest} src={src} alt={alt} />
  if (inLink || typeof src !== "string" || src === "") return image
  return (
    <button
      type="button"
      className="iv-session-markdown__image"
      aria-label={alt === "" ? "Open image" : `Open image: ${alt}`}
      onClick={() => openImage(src, alt)}
    >
      {image}
    </button>
  )
}

const linkRendering: MarkdownLinkRendering = {
  component: SessionLink,
  urlTransform: (url) => (hasFileScheme(url) ? url : defaultUrlTransform(url)),
  code: SessionInlineCode,
  img: SessionImage,
}

function LinkedMarkdown({ text, sessionId }: { text: string; sessionId: string }) {
  const { openLink, revealFolder, failure, workingFolder, homeFolder } = useOpenFileLink(sessionId)
  const files = useListedFiles(sessionId, workingFolder ?? "")
  const blockTargets = useRef(NO_BLOCK_TARGETS)
  blockTargets.current = extendBlockTargets(blockTargets.current, text)
  // Joined in a string, so a streamed token that adds no target leaves what is derived from them as it is.
  const targetKey = blockTargets.current.targets.flat().join("\0")
  const targets = useMemo(() => (targetKey === "" ? [] : targetKey.split("\0")), [targetKey])
  const toCheck = useMemo(
    () => (workingFolder === undefined ? [] : pathsToCheckAmong(targets, workingFolder, files)),
    [targets, workingFolder, files],
  )
  const checked = useCheckedFiles(sessionId, workingFolder ?? "", toCheck)
  const patterns = useAtomValue(textReferencePatternsAtom)
  const textReferences = useMemo<MarkdownTextReferences>(
    () => ({ patterns, component: MarkdownTextReference }),
    [patterns],
  )
  const openViewer = useAtomSet(imageViewerAtom)
  const commands = useAtomValue(agentCommandsOf(sessionId))
  const commandNames = useMemo(
    () =>
      new Set(
        AsyncResult.isSuccess(commands) ? commands.value?.map((command) => `/${command.name}`) : [],
      ),
    [commands],
  )
  // Handlers read the latest closures through a ref, so the context value does not change with each token.
  const latest = useRef({ openLink, revealFolder, openViewer })
  useLayoutEffect(() => {
    latest.current = { openLink, revealFolder, openViewer }
  })
  const handlers = useMemo(
    () => ({
      openLink: (href: string) => latest.current.openLink(href),
      revealFolder: (path: string) => latest.current.revealFolder(path),
      openImage: (src: string, alt: string) =>
        latest.current.openViewer({ sessionId, images: "markdown", src, alt }),
    }),
    [sessionId],
  )
  const targetOf = useCallback(
    (code: string): InlineCodeTarget =>
      workingFolder === undefined
        ? { kind: "code" }
        : inlineCodeTarget(code, workingFolder, files, checked, commandNames, homeFolder),
    [workingFolder, files, checked, commandNames, homeFolder],
  )
  // Joined in a string, so a streamed token that adds no chip leaves the labels, and the context, as they are.
  const chipPaths = useMemo(() => {
    if (workingFolder === undefined) return ""
    const paths = new Set<string>()
    for (const target of targets) {
      if (targetOf(target).kind !== "file") continue
      const link = fileLink(target, workingFolder, homeFolder)
      if (link.kind === "file" || (link.kind === "outside" && outsideFileShaped(target)))
        paths.add(link.path)
    }
    return [...paths].join("\n")
  }, [targets, targetOf, workingFolder, homeFolder])
  const labels = useMemo(
    () => chipLabels(chipPaths === "" ? [] : chipPaths.split("\n")),
    [chipPaths],
  )
  const fileIcons = useFileIcons()
  useCopyAsWritten()
  const links = useMemo<Links>(
    () => ({
      ...handlers,
      targetOf,
      fileIcons,
      chipOf: (target) => {
        const link =
          workingFolder === undefined ? null : fileLink(target, workingFolder, homeFolder)
        if (link === null || link.kind === "none") return null
        const label = labels.get(link.path)
        return label === undefined ? null : { path: link.path, lines: link.lines, label }
      },
    }),
    [handlers, targetOf, fileIcons, workingFolder, homeFolder, labels],
  )
  return (
    <LinksContext.Provider value={links}>
      <ReferenceSession.Provider value={sessionId}>
        <Markdown text={text} linkRendering={linkRendering} textReferences={textReferences} />
      </ReferenceSession.Provider>
      {failure && (
        <div className="iv-session-markdown__failure">
          <ErrorMessage message={failure.text} {...(failure.retry && { onRetry: failure.retry })} />
        </div>
      )}
    </LinksContext.Provider>
  )
}

export function SessionMarkdown({ text, sessionId }: MarkdownProps) {
  return sessionId === undefined ? (
    <Markdown text={text} />
  ) : (
    <LinkedMarkdown text={text} sessionId={sessionId} />
  )
}
