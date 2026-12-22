import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { ExternalPlugin } from "@ivin/contracts/plugin"
import { Cause } from "effect"
import { AsyncResult } from "effect/reactivity"
import { trustExternalPluginOf } from "../atoms/external-plugins.ts"
import { trustFailureMessage } from "../rules/trust-failure-message.ts"

// The hash handed back is the one on screen: a plugin that changed since fails with `PluginContentChanged`.
export function useTrustExternalPlugin({ id, name, hash }: ExternalPlugin) {
  const family = trustExternalPluginOf(`${id}\0${hash}`)
  const result = useAtomValue(family)
  const trust = useAtomSet(family)
  return {
    trust: () => trust({ id, hash }),
    trusting: result.waiting,
    failure: AsyncResult.isFailure(result)
      ? trustFailureMessage(Cause.squash(result.cause), name, `“${name}” is no longer installed.`)
      : null,
  }
}
