import { useAtomValue } from "@effect/atom-react"
import { Suspense, createContext, useContext, type ComponentType } from "react"
import type { TextReferenceProps } from "@ivin/plugin-api/ui"
import { ContributionBoundary, useReportPluginError } from "../../../app/slot-renderer.tsx"
import { textReferencePatternsAtom, textReferencesAtom } from "../../plugin/atoms/contributions.ts"
import { splitMessageReferences } from "../rules/text-references.ts"

function TextReference({
  sessionId,
  index,
  text,
}: {
  sessionId: string
  index: number
  text: string
}) {
  const reference = useAtomValue(textReferencesAtom)[index]
  const onError = useReportPluginError(reference?.pluginId ?? "", "text reference")
  if (reference === undefined) return text
  const Component = reference.component as ComponentType<TextReferenceProps>
  return (
    <ContributionBoundary pluginId={reference.pluginId} fallback={text} onError={onError}>
      <Suspense fallback={text}>
        <Component text={text} sessionId={sessionId} />
      </Suspense>
    </ContributionBoundary>
  )
}

export const ReferenceSession = createContext("")

export function MarkdownTextReference({ index, text }: { index: number; text: string }) {
  return <TextReference sessionId={useContext(ReferenceSession)} index={index} text={text} />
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
