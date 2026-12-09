import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { HarnessCheck } from "@ivin/contracts/server"
import { AsyncResult } from "effect/reactivity"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Button } from "../../../core/components/button/button.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { HarnessMark } from "../../../core/components/harness-mark/harness-mark.tsx"
import { Segmented } from "../../../core/components/segmented/segmented.tsx"
import {
  SetupCheck,
  type SetupCheckProps,
} from "../../../core/components/setup-check/setup-check.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { SlotContribution } from "../../../app/slot-renderer.tsx"
import { isMac } from "../../keybinding/adapters/platform.ts"
import { contributionsAtom, type Contribution } from "../../plugin/atoms/contributions.ts"
import { visibleContributions } from "../../plugin/rules/visible-contributions.ts"
import { useOpenFolder } from "../../project/hooks/use-open-folder.ts"
import { checkHarnessAtom } from "../../server/atoms/check-harness.ts"
import { HARNESSES } from "../../session/rules/harnesses.ts"
import { setSettingOf, shownSettingOf } from "../../setting/atoms/set-setting.ts"
import { useFinishOnboarding } from "../hooks/use-finish-onboarding.ts"
import { WindowMiniature } from "./window-miniature.tsx"
import "./onboarding.css"

type Step =
  | { readonly key: "agent" | "settings" | "open"; readonly title: string; readonly lede: string }
  | { readonly key: string; readonly contribution: Contribution }

const agentCheck = (
  result: AsyncResult.AsyncResult<HarnessCheck, unknown>,
): Pick<SetupCheckProps, "state" | "detail" | "fix"> => {
  if (AsyncResult.isInitial(result) || result.waiting) return { state: "checking", detail: "" }
  if (AsyncResult.isFailure(result))
    return { state: "failed", detail: "ivin could not look for the agent." }
  const { program } = result.value
  if (program === null) return { state: "ready", detail: "Nothing to install" }
  return program.path === null
    ? { state: "missing", detail: "Not found on your PATH", fix: program.install }
    : { state: "ready", detail: program.path }
}

function AgentStep() {
  const result = useAtomValue(checkHarnessAtom)
  const check = useAtomRefresh(checkHarnessAtom)
  const harness = AsyncResult.isSuccess(result) ? HARNESSES[result.value.id] : null
  return (
    <SetupCheck
      name={harness?.name ?? "The agent"}
      mark={<HarnessMark mark={harness?.mark ?? "agent"} />}
      {...agentCheck(result)}
      onCheck={check}
    />
  )
}

function SettingChoice<V extends string>({
  path,
  label,
  options,
}: {
  path: string
  label: string
  options: ReadonlyArray<{ readonly value: V; readonly label: string }>
}) {
  const shown = useAtomValue(shownSettingOf(path))
  const set = useAtomSet(setSettingOf(path))
  return (
    <div className="iv-onboarding__field">
      <Text size="sm" weight="medium">
        {label}
      </Text>
      <Segmented label={label} options={options} value={shown.value as V} onChange={set} />
      {shown.failure !== null && <ErrorMessage message={shown.failure} />}
    </div>
  )
}

function SettingsStep() {
  return (
    <div className="iv-onboarding__fields">
      <SettingChoice
        path="worktrees.newSessionFolder"
        label="A new session starts in"
        options={[
          { value: "checkout", label: "Current checkout" },
          { value: "newWorktree", label: "New worktree" },
        ]}
      />
      <SettingChoice
        path="window.layout"
        label="Window layout"
        options={[
          { value: "plane", label: "One plane" },
          { value: "panels", label: "Two panels" },
        ]}
      />
      <SettingChoice
        path="sidebar.layout"
        label="Projects in the sidebar"
        options={[
          { value: "strip", label: "Strip" },
          { value: "rail", label: "Rail" },
        ]}
      />
    </div>
  )
}

function Miniature({ step }: { step: string }) {
  const result = useAtomValue(checkHarnessAtom)
  const windowLayout = useAtomValue(shownSettingOf("window.layout")).value
  const sidebarLayout = useAtomValue(shownSettingOf("sidebar.layout")).value
  const folder = useAtomValue(shownSettingOf("worktrees.newSessionFolder")).value
  return (
    <section className="iv-onboarding__preview" data-step={step}>
      <WindowMiniature
        windowLayout={windowLayout === "panels" ? "panels" : "plane"}
        sidebarLayout={sidebarLayout === "rail" ? "rail" : "strip"}
        agentReady={agentCheck(result).state === "ready"}
        worktree={folder === "newWorktree"}
      />
    </section>
  )
}

export function Onboarding() {
  const contributions = useAtomValue(contributionsAtom)
  const finish = useFinishOnboarding()
  const { openFolder } = useOpenFolder()
  const agent = agentCheck(useAtomValue(checkHarnessAtom))
  const steps: ReadonlyArray<Step> = [
    { key: "agent", title: "Your agent", lede: "It runs in each session." },
    ...visibleContributions(contributions, "onboarding.step").map((contribution) => ({
      key: contribution.id,
      contribution,
    })),
    { key: "settings", title: "How you work", lede: "You can change these later in Settings." },
    {
      key: "open",
      title: "Open a project",
      lede: isMac() ? "A folder, or a .code-workspace file." : "A folder.",
    },
  ]
  // Kept by key: a plugin's step may arrive while the user is on a later one.
  const [currentKey, setCurrentKey] = useState("agent")
  const index = Math.max(
    0,
    steps.findIndex((step) => step.key === currentKey),
  )
  const step = steps[index]!
  const last = index === steps.length - 1
  const go = (to: number) => setCurrentKey(steps[to]!.key)

  const content = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLDivElement>(null)
  const firstStep = useRef(true)
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false
      return
    }
    const target =
      content.current?.querySelector<HTMLElement>('button, [tabindex="0"]') ??
      next.current?.querySelector<HTMLElement>("button")
    target?.focus({ preventScroll: true })
  }, [step.key])

  const title =
    "contribution" in step ? (step.contribution.title ?? step.contribution.pluginId) : step.title
  const lede = "contribution" in step ? step.contribution.description : step.lede
  const missing = step.key === "agent" && (agent.state === "missing" || agent.state === "failed")
  let body: ReactNode
  if ("contribution" in step)
    body = <SlotContribution<"onboarding.step"> contribution={step.contribution} props={{}} />
  else if (step.key === "agent") body = <AgentStep />
  else if (step.key === "settings") body = <SettingsStep />
  else
    body = (
      <div>
        <Button
          variant="primary"
          icon="folder-open"
          onClick={() => {
            void finish()
            openFolder()
          }}
        >
          Open…
        </Button>
      </div>
    )

  return (
    <div className="iv-onboarding">
      <section className="iv-onboarding__step" aria-label="Set up ivin">
        <div
          className="iv-onboarding__progress"
          aria-label={`Step ${index + 1} of ${steps.length}`}
        >
          {steps.map((each, i) => (
            <span
              key={each.key}
              className="iv-onboarding__dash"
              data-current={i === index || undefined}
              data-done={i < index || undefined}
            />
          ))}
        </div>
        <div className="iv-onboarding__content" key={step.key} ref={content}>
          <header className="iv-onboarding__heading">
            <h1 className="iv-onboarding__title">{title}</h1>
            {lede !== undefined && (
              <Text tone="muted" as="p">
                {lede}
              </Text>
            )}
          </header>
          {body}
        </div>
        <footer className="iv-onboarding__footer" ref={next}>
          {index > 0 ? (
            <Button variant="ghost" icon="arrow-left" onClick={() => go(index - 1)}>
              Back
            </Button>
          ) : (
            <span />
          )}
          {!last && (
            <Button
              variant={missing || agent.state === "checking" ? "secondary" : "primary"}
              onClick={() => go(index + 1)}
            >
              {missing ? "Continue without it" : "Continue"}
            </Button>
          )}
        </footer>
      </section>
      <Miniature step={step.key} />
    </div>
  )
}
