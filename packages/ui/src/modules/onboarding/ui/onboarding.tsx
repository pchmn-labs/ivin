import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { SettingPath } from "@ivin/contracts/setting"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Button } from "../../../core/components/button/button.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { HarnessMark } from "../../../core/components/harness-mark/harness-mark.tsx"
import { Segmented } from "../../../core/components/segmented/segmented.tsx"
import {
  SetupCheck,
  SetupCheckReport,
  type SetupCheckProps,
} from "../../../core/components/setup-check/setup-check.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { SlotContribution } from "../../../app/slot-renderer.tsx"
import { isMac } from "../../keybinding/adapters/platform.ts"
import { contributionsAtom, type Contribution } from "../../plugin/atoms/contributions.ts"
import { visibleContributions } from "../../plugin/rules/visible-contributions.ts"
import { useOpenFolder } from "../../project/hooks/use-open-folder.ts"
import { setSettingOf, shownSettingOf } from "../../setting/atoms/set-setting.ts"
import { useFinishOnboarding } from "../hooks/use-finish-onboarding.ts"
import { useAgentCheck } from "../hooks/use-agent-check.ts"
import { settingChoices } from "../rules/setting-choices.ts"
import { WindowMiniature } from "./window-miniature.tsx"
import "./onboarding.css"

type Step =
  | { readonly key: "agent" | "settings" | "open"; readonly title: string; readonly lede: string }
  | { readonly key: string; readonly contribution: Contribution }

function AgentStep() {
  const { harness, check, refresh } = useAgentCheck()
  return (
    <SetupCheck
      name={harness?.name ?? "The agent"}
      mark={<HarnessMark mark={harness?.mark ?? "agent"} />}
      {...check}
      onCheck={refresh}
    />
  )
}

function SettingChoice({ path, label }: { path: SettingPath; label: string }) {
  const shown = useAtomValue(shownSettingOf(path))
  const set = useAtomSet(setSettingOf(path))
  return (
    <div className="iv-onboarding__field">
      <Text size="sm" weight="medium">
        {label}
      </Text>
      <Segmented
        label={label}
        options={settingChoices(path)}
        value={String(shown.value)}
        onChange={set}
      />
      {shown.failure !== null && <ErrorMessage message={shown.failure} />}
    </div>
  )
}

function SettingsStep() {
  return (
    <div className="iv-onboarding__fields">
      <SettingChoice path="worktrees.newSessionFolder" label="A new session starts in" />
      <SettingChoice path="window.layout" label="Window layout" />
      <SettingChoice path="sidebar.layout" label="Projects in the sidebar" />
    </div>
  )
}

function Miniature({ step }: { step: string }) {
  const { check } = useAgentCheck()
  const windowLayout = useAtomValue(shownSettingOf("window.layout")).value
  const sidebarLayout = useAtomValue(shownSettingOf("sidebar.layout")).value
  const folder = useAtomValue(shownSettingOf("worktrees.newSessionFolder")).value
  return (
    <section className="iv-onboarding__preview" data-step={step}>
      <WindowMiniature
        windowLayout={windowLayout === "panels" ? "panels" : "plane"}
        sidebarLayout={sidebarLayout === "rail" ? "rail" : "strip"}
        agentReady={check.state === "ready"}
        worktree={folder === "newWorktree"}
      />
    </section>
  )
}

export function Onboarding() {
  const contributions = useAtomValue(contributionsAtom)
  const finish = useFinishOnboarding()
  const { openFolder } = useOpenFolder()
  const [check, setCheck] = useState<SetupCheckProps["state"] | null>(null)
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
  const go = (to: number) => {
    setCheck(null)
    setCurrentKey(steps[to]!.key)
  }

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
  const missing = check === "missing" || check === "failed"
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
          <SetupCheckReport.Provider value={setCheck}>{body}</SetupCheckReport.Provider>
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
              variant={missing || check === "checking" ? "secondary" : "primary"}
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
