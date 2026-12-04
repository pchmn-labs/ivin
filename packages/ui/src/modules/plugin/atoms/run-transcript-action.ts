import type { AtomRegistry } from "effect/reactivity"
import type { TranscriptMessage, TranscriptSelection } from "@ivin/plugin-api/ui"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import type { TranscriptActionContribution } from "./contributions.ts"
import { reportPluginFailureAtom } from "./report-plugin-failure.ts"

export type TranscriptTarget =
  | { readonly on: "selection"; readonly selection: TranscriptSelection }
  | { readonly on: "message"; readonly message: TranscriptMessage }

export const runTranscriptAction = (
  registry: AtomRegistry.AtomRegistry,
  { pluginId, action }: TranscriptActionContribution,
  target: TranscriptTarget,
): void => {
  // async turns an action that throws synchronously into a rejection.
  const run = async (): Promise<unknown> => {
    if (action.on === "selection" && target.on === "selection") return action.run(target.selection)
    if (action.on === "message" && target.on === "message") return action.run(target.message)
  }
  void run().catch((error: unknown) => {
    console.error(`plugin ${pluginId} transcript action ${action.title} threw`, error)
    notify({ message: `${action.title} failed.` })
    registry.set(reportPluginFailureAtom, {
      id: pluginId,
      reason: `Its transcript action "${action.title}" threw: ${error instanceof Error ? error.message : String(error)}`,
    })
  })
}
