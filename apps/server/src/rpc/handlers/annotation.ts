import { AnnotationRpcs } from "@ivin/contracts/annotation"
import { Layer } from "effect"
import { layerSqliteAnnotationStore } from "../../modules/annotation/adapters/sqlite-annotation-store.ts"
import { addAnnotation } from "../../modules/annotation/usecases/add-annotation.ts"
import { layerAnnotationFeed } from "../../modules/annotation/usecases/annotation-feed.ts"
import { listAnnotations } from "../../modules/annotation/usecases/list-annotations.ts"
import { removeAnnotation } from "../../modules/annotation/usecases/remove-annotation.ts"
import { watchAnnotations } from "../../modules/annotation/usecases/watch-annotations.ts"
import { logFailures } from "./log-failures.ts"

export const layerAnnotationAdapters = Layer.mergeAll(
  layerSqliteAnnotationStore,
  layerAnnotationFeed,
)

export const layerAnnotationServices = layerAnnotationAdapters

export const annotationHandlers = AnnotationRpcs.toLayer(
  logFailures(
    AnnotationRpcs.of({
      "annotation.add": ({ target, ns, kind, data }) => addAnnotation(target, ns, kind, data),
      "annotation.remove": ({ id }) => removeAnnotation(id),
      "annotation.list": ({ target, kind }) => listAnnotations(target, kind),
      "annotation.watch": ({ target }) => watchAnnotations(target),
    }),
  ),
)
