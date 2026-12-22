import type { AnnotationTarget } from "@ivin/contracts/annotation"
import { Effect } from "effect"
import { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { AnnotationFeed } from "./annotation-feed.ts"
import { AnnotationStore } from "./annotation-store.ts"

// `projectPath` is given because the target may already be deleted.
export const removeTargetAnnotations = (target: AnnotationTarget, projectPath: string) =>
  Effect.gen(function* () {
    const store = yield* AnnotationStore
    const feed = yield* AnnotationFeed
    const bridge = yield* PluginBridge
    const removed = yield* store.list(target, null)
    yield* store.removeByTarget(target)
    yield* Effect.forEach(removed, (annotation) =>
      feed
        .publish({ _tag: "removed", id: annotation.id, target })
        .pipe(
          Effect.andThen(
            bridge.publish(
              "annotation.removed",
              Effect.succeed({ kind: "annotation.removed", annotation, projectPath }),
            ),
          ),
        ),
    )
  })
