import { Effect, PubSub, Stream } from "effect"
import {
  AnnotationNotFound,
  AnnotationRpcs,
  annotationKinds,
  type Annotation,
  type AnnotationChange,
  type AnnotationTarget,
} from "@ivin/contracts/annotation"
import { makeFakeClock, type FakeClock } from "./core.ts"

export const fakeAnnotationSlice = (options: { readonly clock?: FakeClock } = {}) => {
  const clock = options.clock ?? makeFakeClock()
  const annotations = new Map<string, Annotation>()
  const annotationChanges = Effect.runSync(PubSub.unbounded<AnnotationChange>())
  let annotationRemovalFails = false

  const sameTarget = (a: AnnotationTarget, b: AnnotationTarget) =>
    JSON.stringify(a) === JSON.stringify(b)
  const annotationsOf = (target: AnnotationTarget) =>
    [...annotations.values()].filter((annotation) => sameTarget(annotation.target, target))
  const removeAnnotation = (annotation: Annotation) => {
    annotations.delete(annotation.id)
    Effect.runSync(
      PubSub.publish(annotationChanges, {
        _tag: "removed",
        id: annotation.id,
        target: annotation.target,
      }),
    )
  }
  const keyOf = (kind: string, data: unknown) =>
    Object.hasOwn(annotationKinds, kind)
      ? (data as Record<string, unknown>)[annotationKinds[kind as keyof typeof annotationKinds].key]
      : undefined

  const handlers = AnnotationRpcs.of({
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
        const at = clock.tick()
        const key = keyOf(kind, data)
        const same = annotationsOf(target).find(
          (a) => key !== undefined && a.ns === ns && a.kind === kind && keyOf(kind, a.data) === key,
        )
        const annotation: Annotation = same
          ? { ...same, data, updatedAt: at }
          : {
              id: `annotation-${clock.nextId()}`,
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
        if (annotationRemovalFails) return Effect.die(new Error("connection lost"))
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
  })

  return {
    group: AnnotationRpcs,
    handlers,
    removeForSession: (sessionId: string) =>
      annotationsOf({ _tag: "session", sessionId }).forEach(removeAnnotation),
    controls: {
      // Makes `annotation.remove` fail with an error no contract names, as a lost connection does.
      get annotationRemovalFails() {
        return annotationRemovalFails
      },
      set annotationRemovalFails(value: boolean) {
        annotationRemovalFails = value
      },
    },
  }
}
