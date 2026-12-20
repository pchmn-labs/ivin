import { useAtomValue } from "@effect/atom-react"
import { Suspense, createContext, useContext, type ComponentType, type ReactNode } from "react"
import type { TextReferenceProps } from "@ivin/plugin-api/ui"
import { ContributionBoundary, useReportPluginError } from "../../../app/slot-renderer.tsx"
import {
  textReferencePatternsAtom,
  shownTextReferencesAtom,
} from "../../plugin/atoms/contributions.ts"
import { splitMessageReferences } from "../rules/text-references.ts"

function TextReference({
  sessionId,
  index,
  text,
  fallback = text,
}: {
  sessionId: string
  index: number
  text: string
  fallback?: ReactNode
}) {
  const reference = useAtomValue(shownTextReferencesAtom)[index]
  const onError = useReportPluginError(reference?.pluginId ?? "", "text reference")
  if (reference === undefined) return fallback
  const Component = reference.component as ComponentType<TextReferenceProps>
  return (
    <ContributionBoundary pluginId={reference.pluginId} fallback={fallback} onError={onError}>
      <Suspense fallback={fallback}>
        <Component text={text} sessionId={sessionId} fallback={fallback} />
      </Suspense>
    </ContributionBoundary>
  )
}

export const ReferenceSession = createContext("")

export function MarkdownTextReference({
  index,
  text,
  fallback,
}: {
  index: number
  text: string
  fallback?: ReactNode
}) {
  return (
    <TextReference
      sessionId={useContext(ReferenceSession)}
      index={index}
      text={text}
      {...(fallback !== undefined && { fallback })}
    />
  )
}

export function ReferencedText({ sessionId, text }: { sessionId: string; text: string }) {
  const patterns = useAtomValue(textReferencePatternsAtom)
  return splitMessageReferences(text, patterns).map((piece, at) =>
    piece.kind === "text" ? (
      piece.text
    ) : (
      <TextReference key={at} sessionId={sessionId} index={piece.index} text={piece.text} />
    ),
  )
}
