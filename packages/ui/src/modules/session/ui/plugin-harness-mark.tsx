import type { HarnessMarkProps } from "@ivin/plugin-api/ui"
import { HarnessMark } from "../../../core/components/harness-mark/harness-mark.tsx"
import { HARNESSES } from "../rules/harnesses.ts"

export function PluginHarnessMark({ harness, size }: HarnessMarkProps) {
  return (
    <>
      <HarnessMark mark={HARNESSES[harness].mark} {...(size !== undefined && { size })} />
      <span className="iv-visually-hidden">{HARNESSES[harness].providerName}</span>
    </>
  )
}
