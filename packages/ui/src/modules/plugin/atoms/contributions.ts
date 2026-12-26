import { Atom } from "effect/reactivity"
import type {
  CompletionSource,
  EditorExtension,
  FileIcon,
  IconName,
  Highlights,
  MessageMarks,
  SessionAction,
  SlotName,
  TranscriptAction,
  TranscriptMarks,
  TranscriptRowFilter,
} from "@ivin/plugin-api/ui"
import type { AgentToolContribution } from "../../transcript/rules/agent-tool-call.ts"
import { shownInSelectedProject } from "./plugins-only-in.ts"

export interface Contribution {
  readonly id: string
  readonly pluginId: string
  readonly slot: SlotName
  readonly component: unknown
  readonly order: number
  readonly replaces: string | undefined
  readonly tool: string | undefined
  readonly title: string | undefined
  readonly description: string | undefined
  readonly badge: unknown
  readonly icon: IconName | undefined
  readonly command: string | undefined
}

export const contributionsAtom = Atom.make<ReadonlyArray<Contribution>>([]).pipe(Atom.keepAlive)

export const editorContributionsAtom = Atom.make<
  ReadonlyArray<{ readonly pluginId: string; readonly extension: EditorExtension }>
>([]).pipe(Atom.keepAlive)

const shownEditorContributionsAtom = shownInSelectedProject(editorContributionsAtom)

export const editorExtensionsAtom = Atom.readable((get): ReadonlyArray<EditorExtension> =>
  get(shownEditorContributionsAtom).map((contribution) => contribution.extension),
)

export const fileIconContributionsAtom = Atom.make<
  ReadonlyArray<{ readonly pluginId: string; readonly icon: FileIcon }>
>([]).pipe(Atom.keepAlive)

const shownFileIconContributionsAtom = shownInSelectedProject(fileIconContributionsAtom)

export const fileIconsAtom = Atom.readable((get): ReadonlyArray<FileIcon> =>
  get(shownFileIconContributionsAtom).map((contribution) => contribution.icon),
)

export interface TextReferenceContribution {
  readonly pluginId: string
  readonly pattern: RegExp
  readonly component: unknown
}

export const textReferencesAtom = Atom.make<ReadonlyArray<TextReferenceContribution>>([]).pipe(
  Atom.keepAlive,
)

// Kept alive so the array keeps its identity, which every block of every answer is memoized on.
export const shownTextReferencesAtom = shownInSelectedProject(textReferencesAtom)

export const textReferencePatternsAtom = Atom.readable((get): ReadonlyArray<RegExp> =>
  get(shownTextReferencesAtom).map((reference) => reference.pattern),
).pipe(Atom.keepAlive)

export const completionContributionsAtom = Atom.make<
  ReadonlyArray<{ readonly id: string; readonly pluginId: string; readonly use: CompletionSource }>
>([]).pipe(Atom.keepAlive)

export interface TranscriptActionContribution {
  readonly pluginId: string
  readonly action: TranscriptAction
}

export const transcriptActionsAtom = Atom.make<ReadonlyArray<TranscriptActionContribution>>(
  [],
).pipe(Atom.keepAlive)

export interface SessionActionContribution {
  readonly pluginId: string
  readonly action: SessionAction
}

export const sessionActionsAtom = Atom.make<ReadonlyArray<SessionActionContribution>>([]).pipe(
  Atom.keepAlive,
)

export const transcriptMarksAtom = Atom.make<
  ReadonlyArray<{ readonly pluginId: string; readonly marks: TranscriptMarks }>
>([]).pipe(Atom.keepAlive)

export const transcriptFiltersAtom = Atom.make<
  ReadonlyArray<{ readonly pluginId: string; readonly filter: TranscriptRowFilter }>
>([]).pipe(Atom.keepAlive)

export const agentToolsAtom = Atom.make<ReadonlyArray<AgentToolContribution>>([]).pipe(
  Atom.keepAlive,
)

export const messageMarksAtom = Atom.make<
  ReadonlyArray<{ readonly pluginId: string; readonly marks: MessageMarks }>
>([]).pipe(Atom.keepAlive)

export const highlightsAtom = Atom.make<
  ReadonlyArray<{ readonly pluginId: string; readonly highlights: Highlights }>
>([]).pipe(Atom.keepAlive)

// The slots each active plugin's manifest declares under `ivin.slots`.
export const declaredSlotsAtom = Atom.make<
  ReadonlyArray<{ readonly pluginId: string; readonly slot: string }>
>([]).pipe(Atom.keepAlive)

// The stylesheet of each active plugin that has one, as its manifest's `ivin.style` file holds it.
export const pluginStylesAtom = Atom.make<
  ReadonlyArray<{ readonly pluginId: string; readonly css: string }>
>([]).pipe(Atom.keepAlive)

// What the selected project shows: a plugin off in it adds none of these.
export const shownCompletionContributionsAtom = shownInSelectedProject(completionContributionsAtom)
export const shownTranscriptActionsAtom = shownInSelectedProject(transcriptActionsAtom)
export const shownSessionActionsAtom = shownInSelectedProject(sessionActionsAtom)
export const shownTranscriptMarksAtom = shownInSelectedProject(transcriptMarksAtom)
export const shownTranscriptFiltersAtom = shownInSelectedProject(transcriptFiltersAtom)
export const transcriptFilterListAtom = Atom.readable((get): ReadonlyArray<TranscriptRowFilter> =>
  get(shownTranscriptFiltersAtom).map((entry) => entry.filter),
).pipe(Atom.keepAlive)
export const shownAgentToolsAtom = shownInSelectedProject(agentToolsAtom)
export const shownMessageMarksAtom = shownInSelectedProject(messageMarksAtom)
export const shownHighlightsAtom = shownInSelectedProject(highlightsAtom)
