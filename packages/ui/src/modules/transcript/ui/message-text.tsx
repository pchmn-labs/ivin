import { useAtomValue } from "@effect/atom-react"
import { memo, useState } from "react"
import { AsyncResult } from "effect/reactivity"
import type { MessageTextProps } from "@ivin/plugin-api/ui"
import { projectPathOf } from "../../session/atoms/open-sessions.ts"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { agentCommandsOf } from "../../session/atoms/list-agent-commands.ts"
import { deletedImageIdsAtom } from "../atoms/delete-images.ts"
import { imageSrc, thumbnailSrc } from "../atoms/sent-images.ts"
import { agentCommandTag } from "../rules/agent-command-tag.ts"
import { isImageDeleted } from "../rules/image-deleted.ts"
import { leadingAgentCommand } from "../rules/leading-agent-command.ts"
import { useJumpToQuote } from "../hooks/use-jump-to-quote.ts"
import { messageParts } from "../rules/message-parts.ts"
import { AgentCommandPreview } from "./agent-command-preview.tsx"
import { ImageMarker } from "./image-marker.tsx"
import { ReferencedText } from "./text-reference.tsx"
import { PastedMarker, PastedTile, useOpenPastedText } from "./pasted-text.tsx"
import { QuoteMarker } from "./quoted-text.tsx"
import { AttachedFileChip, AttachedFileMarker, useOpenAttachedFile } from "./attached-file.tsx"
import { useOpenSessionImage } from "./message-images.tsx"
import "./message-images.css"

export const MessageText = memo(function MessageText({
  sessionId,
  itemId,
  text,
  images,
}: MessageTextProps) {
  const openImage = useOpenSessionImage(sessionId)
  const openPaste = useOpenPastedText(sessionId)
  const openPastedText = (pasted: string, index: number) =>
    openPaste(pasted, itemId === undefined ? undefined : { itemId, index })
  const openFile = useOpenAttachedFile(sessionId)
  const jumpToQuote = useJumpToQuote(sessionId)
  const [hotPaste, setHotPaste] = useState<number | null>(null)
  const deletedIds = useAtomValue(deletedImageIdsAtom)
  const parts = messageParts(text, images)
  const pastes = parts.flatMap((part) => (part.type === "paste" ? [part.text] : []))
  const files = parts.flatMap((part) => (part.type === "file" ? [part.file] : []))
  return (
    <>
      {pastes.length > 0 && (
        <div className="iv-message-pastes">
          {pastes.map((pasted, at) => (
            <PastedTile
              key={at}
              text={pasted}
              hot={hotPaste === at}
              onHot={(hot) => setHotPaste(hot ? at : null)}
              onOpen={() => void openPastedText(pasted, at)}
            />
          ))}
        </div>
      )}
      {files.length > 0 && (
        <div className="iv-attached-files">
          {files.map((file, at) => (
            <AttachedFileChip key={at} file={file} onOpen={() => void openFile(file)} />
          ))}
        </div>
      )}
      <p className="iv-message-text">
        {parts.map((part, index) => {
          if (part.type === "paste") {
            const at = parts.slice(0, index).filter((before) => before.type === "paste").length
            return (
              <PastedMarker
                key={index}
                text={part.text}
                hot={hotPaste === at}
                onHot={(hot) => setHotPaste(hot ? at : null)}
                onOpen={() => void openPastedText(part.text, at)}
              />
            )
          }
          if (part.type === "quote")
            return (
              <QuoteMarker
                key={index}
                quote={part.quote}
                onOpen={() => void jumpToQuote(part.quote)}
              />
            )
          if (part.type === "file")
            return (
              <AttachedFileMarker
                key={index}
                file={part.file}
                onOpen={() => void openFile(part.file)}
              />
            )
          return part.type === "text" ? (
            <TextPart key={index} sessionId={sessionId} text={part.text} first={index === 0} />
          ) : (
            <ImageMarker
              key={index}
              imageId={part.image.id}
              number={part.image.number}
              src={imageSrc(sessionId, part.image)}
              thumbnail={thumbnailSrc(sessionId, part.image)}
              deleted={isImageDeleted(part.image, deletedIds)}
              onOpen={() => openImage(part.image.id)}
            />
          )
        })}
      </p>
    </>
  )
})

function TextPart({ sessionId, text, first }: { sessionId: string; text: string; first: boolean }) {
  const command = first ? leadingAgentCommand(text) : null
  if (command === null) return <ReferencedText sessionId={sessionId} text={text} />
  return (
    <>
      <SentAgentCommand sessionId={sessionId} name={command} />
      <ReferencedText sessionId={sessionId} text={text.slice(command.length)} />
    </>
  )
}

function SentAgentCommand({ sessionId, name }: { sessionId: string; name: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <span
      className="iv-message-text__agent-command"
      onPointerEnter={(event) => setAnchor(event.currentTarget)}
      onPointerLeave={() => setAnchor(null)}
    >
      {name}
      {anchor && <SentAgentCommandCard sessionId={sessionId} name={name} anchor={anchor} />}
    </span>
  )
}

// Reads the session's list only once the pointer is on the name.
function SentAgentCommandCard({
  sessionId,
  name,
  anchor,
}: {
  sessionId: string
  name: string
  anchor: HTMLElement
}) {
  const result = useAtomValue(agentCommandsOf(sessionId))
  const projectPath = useAtomValue(projectPathOf(sessionId))
  const projectName =
    useAtomValue(projectsAtom.value).projects.find((p) => p.path === projectPath)?.name ?? ""
  const command = AsyncResult.isSuccess(result)
    ? result.value?.find((candidate) => `/${candidate.name}` === name)
    : undefined
  if (!command) return null
  return (
    <AgentCommandPreview
      anchor={anchor}
      name={name}
      argumentHint={command.argumentHint}
      description={command.description}
      tag={agentCommandTag(command.source, projectName)}
    />
  )
}
