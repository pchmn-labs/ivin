import { Effect, PubSub, Stream } from "effect"
import {
  AnnotationNotFound,
  annotationKinds,
  type Annotation,
  type AnnotationChange,
  type AnnotationTarget,
} from "@ivin/contracts/annotation"
import type { FakeState, RpcHandlers } from "./state.ts"

export const makeAnnotation = (state: FakeState) => {
  const { annotations, annotationChanges, annotationsOf, removeAnnotation, sameTarget, tick } =
    state
  const keyOf = (kind: string, data: unknown) =>
    Object.hasOwn(annotationKinds, kind)
      ? (data as Record<string, unknown>)[annotationKinds[kind as keyof typeof annotationKinds].key]
      : undefined
  const handlers = {
    "annotation.add": ({
      target,
      ns,
      kind,
      data,
    }: {
      target: AnnotationTarget
      ns: string
      kind: string
      data: Annotation["data"]
    }) =>
      Effect.sync(() => {
        const at = tick()
        const key = keyOf(kind, data)
        const same = annotationsOf(target).find(
          (a) => key !== undefined && a.ns === ns && a.kind === kind && keyOf(kind, a.data) === key,
        )
        const annotation: Annotation = same
          ? { ...same, data, updatedAt: at }
          : {
              id: `annotation-${state.nextId++}`,
              target,
              ns,
              kind,
              data,
              createdAt: at,
              updatedAt: at,
            }
        annotations.set(annotation.id, annotation)
        Effect.runSync(PubSub.publish(annotationChanges, { _tag: "changed", annotation }))
        return annotation
      }),
    "annotation.remove": ({ id }: { id: string }) =>
      Effect.suspend(() => {
        if (state.fake.annotationRemovalFails) return Effect.die(new Error("connection lost"))
        const annotation = annotations.get(id)
        if (!annotation) return Effect.fail(new AnnotationNotFound({ id }))
        removeAnnotation(annotation)
        return Effect.void
      }),
    "annotation.list": ({ target, kind }: { target: AnnotationTarget; kind: string | null }) =>
      Effect.sync(() => annotationsOf(target).filter((a) => kind === null || a.kind === kind)),
    "annotation.watch": ({ target }: { target: AnnotationTarget }) =>
      Stream.unwrap(
        Effect.map(PubSub.subscribe(annotationChanges), (subscription) =>
          Stream.fromIterable(
            annotationsOf(target).map((annotation): AnnotationChange => ({
              _tag: "changed",
              annotation,
            })),
          ).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(
                Stream.filter((change) =>
                  sameTarget(
                    change._tag === "changed" ? change.annotation.target : change.target,
                    target,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
  } satisfies Partial<RpcHandlers>
  return { handlers, controls: { annotationRemovalFails: false } }
}
