import { useAtomSet } from "@effect/atom-react"
import type { MarkdownProps } from "@ivin/plugin-api/ui"
import { useAtomValue } from "@effect/atom-react"
import { AsyncResult } from "effect/reactivity"
import { createContext, useContext, useMemo, type ComponentProps, type MouseEvent } from "react"
import { defaultUrlTransform, type ExtraProps } from "react-markdown"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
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
import {
  hasFileScheme,
  inlineCodeTarget,
  pathsToCheck,
  type InlineCodeTarget,
} from "../rules/file-link.ts"
import "./session-markdown.css"

interface Links {
  readonly targetOf: (code: string) => InlineCodeTarget
  // Answers true when it handled the link, so the browser does not follow it.
  readonly openLink: (href: string) => boolean
  readonly revealFolder: (path: string) => void
  readonly openImage: (src: string, alt: string) => void
}

const LinksContext = createContext<Links>({
  targetOf: () => ({ kind: "code" }),
  openLink: () => false,
  revealFolder: () => {},
  openImage: () => {},
})
const InLink = createContext(false)

function SessionLink({ href = "", node: _node, ...rest }: ComponentProps<"a"> & ExtraProps) {
  const { openLink } = useContext(LinksContext)
  const follow = (event: MouseEvent) => {
    if (openLink(href)) event.preventDefault()
  }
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
  const { targetOf, openLink, revealFolder } = useContext(LinksContext)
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
  const toCheck = workingFolder === undefined ? [] : pathsToCheck(text, workingFolder, files)
  const checked = useCheckedFiles(sessionId, workingFolder ?? "", toCheck)
  const patterns = useAtomValue(textReferencePatternsAtom)
  const textReferences = useMemo<MarkdownTextReferences>(
    () => ({ patterns, component: MarkdownTextReference }),
    [patterns],
  )
  const openViewer = useAtomSet(imageViewerAtom)
  const openImage = (src: string, alt: string) =>
    openViewer({ sessionId, images: "markdown", src, alt })
  const commands = useAtomValue(agentCommandsOf(sessionId))
  const commandNames = useMemo(
    () =>
      new Set(
        AsyncResult.isSuccess(commands) ? commands.value?.map((command) => `/${command.name}`) : [],
      ),
    [commands],
  )
  const targetOf = (code: string): InlineCodeTarget =>
    workingFolder === undefined
      ? { kind: "code" }
      : inlineCodeTarget(code, workingFolder, files, checked, commandNames, homeFolder)
  return (
    <LinksContext.Provider value={{ targetOf, openLink, revealFolder, openImage }}>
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
