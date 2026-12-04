import type { AtomRegistry } from "effect/reactivity"
import type { TranscriptSelection } from "@ivin/plugin-api/ui"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import type { TranscriptActionContribution } from "./contributions.ts"
import { reportPluginFailureAtom } from "./report-plugin-failure.ts"

export const runTranscriptAction = (
  registry: AtomRegistry.AtomRegistry,
  { pluginId, action }: TranscriptActionContribution,
  selection: TranscriptSelection,
): void => {
  // async turns an action that throws synchronously into a rejection.
  const run = async (): Promise<unknown> => action.run(selection)
  void run().catch((error: unknown) => {
    console.error(`plugin ${pluginId} transcript action ${action.title} threw`, error)
    notify({ message: `${action.title} failed.` })
    registry.set(reportPluginFailureAtom, {
      id: pluginId,
      reason: `Its transcript action "${action.title}" threw: ${error instanceof Error ? error.message : String(error)}`,
    })
  })
}
