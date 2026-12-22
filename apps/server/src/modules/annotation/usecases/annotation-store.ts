import type { Annotation, AnnotationTarget } from "@ivin/contracts/annotation"
import { Context, type Effect } from "effect"

export class AnnotationStore extends Context.Service<
  AnnotationStore,
  {
    readonly find: (id: string) => Effect.Effect<Annotation | null>
    // The project of the session or project the target names, archived sessions included; null when it is not stored.
    readonly projectPathOf: (target: AnnotationTarget) => Effect.Effect<string | null>
    readonly list: (
      target: AnnotationTarget,
      kind: string | null,
    ) => Effect.Effect<readonly Annotation[]>
    // With a key, updates the target's annotation of the same ns, kind and key, keeping its id.
    // `previous` is that annotation before the write, null when there was none.
    readonly save: (
      annotation: Annotation,
      key: string | null,
    ) => Effect.Effect<{ readonly saved: Annotation; readonly previous: Annotation | null }>
    readonly remove: (id: string) => Effect.Effect<void>
    readonly removeByTarget: (target: AnnotationTarget) => Effect.Effect<void>
  }
>()("ivin/server/AnnotationStore") {}
