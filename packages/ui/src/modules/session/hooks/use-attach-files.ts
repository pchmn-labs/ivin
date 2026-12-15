import { RegistryContext } from "@effect/atom-react"
import { Effect, Exit } from "effect"
import { AtomRegistry } from "effect/reactivity"
import { useCallback, useContext } from "react"
import { type AttachResult, attachFileOf } from "../atoms/attach-files.ts"
import { imageSpaceChangedAtom } from "../../transcript/atoms/get-image-space.ts"

export const useAttachFiles = () => {
  const registry = useContext(RegistryContext)
  return useCallback(
    ({ sessionId, paths }: { readonly sessionId: string; readonly paths: ReadonlyArray<string> }) =>
      Promise.all(
        paths.map(async (path): Promise<AttachResult> => {
          const atom = attachFileOf(crypto.randomUUID())
          registry.set(atom, { sessionId, path })
          const exit = await Effect.runPromiseExit(
            AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }),
          )
          // Even a failed copy changed the space while its folder existed.
          registry.set(imageSpaceChangedAtom, registry.get(imageSpaceChangedAtom) + 1)
          return Exit.isSuccess(exit) ? exit.value : { kind: "failed" }
        }),
      ),
    [registry],
  )
}
