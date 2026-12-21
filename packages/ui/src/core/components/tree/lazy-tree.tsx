import { Suspense, lazy } from "react"
import type { TreeProps } from "./tree.tsx"

const LoadedTree = lazy(() => import("./tree.tsx").then((m) => ({ default: m.Tree })))

export function LazyTree(props: TreeProps) {
  return (
    <Suspense fallback={null}>
      <LoadedTree {...props} />
    </Suspense>
  )
}
