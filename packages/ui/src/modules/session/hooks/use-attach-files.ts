import { RegistryContext } from "@effect/atom-react"
import { Effect, Exit } from "effect"
import { AtomRegistry } from "effect/reactivity"
import { useCallback, useContext } from "react"
import { type AttachResult, attachFileOf } from "../atoms/attach-files.ts"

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
          return Exit.isSuccess(exit) ? exit.value : { kind: "failed" }
        }),
      ),
    [registry],
  )
}
