import { useEffect, useRef, useState, type ComponentType } from "react"
import { Button } from "../core/components/button/button.tsx"
import { ClaudeMark } from "../core/components/harness-mark/harness-mark.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { Segmented } from "../core/components/segmented/segmented.tsx"
import { Text } from "../core/components/text/text.tsx"
import { Check, MiniWindow, OnboardingProvider, useOnboarding } from "./onboarding.tsx"

export interface Variant {
  readonly name: string
  readonly Body: ComponentType
}

const STEPS = [
  { key: "agent", title: "Your agent", lede: "It runs in each session." },
  { key: "github", title: "GitHub", lede: "Shows each session's pull request and its checks." },
  { key: "settings", title: "How you work", lede: "You can change these later in Settings." },
  { key: "open", title: "Open a project", lede: "A folder, or a .code-workspace file." },
] as const

function Settings() {
  const o = useOnboarding()
  return (
    <div className="proto-step">
      <div className="proto-field">
        <Text size="sm" weight="medium">
          A new session starts in
        </Text>
        <Segmented
          label="A new session starts in"
          value={o.folder}
          onChange={o.setFolder}
          options={[
            { value: "checkout", label: "Current checkout" },
            { value: "newWorktree", label: "New worktree" },
          ]}
        />
      </div>
      <div className="proto-field">
        <Text size="sm" weight="medium">
          Window layout
        </Text>
        <Segmented
          label="Window layout"
          value={o.windowLayout}
          onChange={o.setWindowLayout}
          options={[
            { value: "plane", label: "One plane" },
            { value: "panels", label: "Two panels" },
          ]}
        />
      </div>
      <div className="proto-field">
        <Text size="sm" weight="medium">
          Projects in the sidebar
        </Text>
        <Segmented
          label="Projects in the sidebar"
          value={o.sidebar}
          onChange={o.setSidebar}
          options={[
            { value: "strip", label: "Strip" },
            { value: "rail", label: "Rail" },
          ]}
        />
      </div>
    </div>
  )
}

function Onboarding() {
  const o = useOnboarding()
  const [step, setStep] = useState(0)
  const { key, title, lede } = STEPS[step]!
  const content = useRef<HTMLDivElement>(null)
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    content.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true })
  }, [step])
  const check = key === "agent" ? o.agent : key === "github" ? o.gh : "found"

  if (o.finished)
    return (
      <div className="proto-finished">
        <Text tone="muted">The system's open dialog shows here, then the project.</Text>
        <Text size="sm" tone="faint">
          Press R to run the onboarding again.
        </Text>
      </div>
    )

  return (
    <div className="proto-preview">
      <section className="proto-preview__left">
        <div className="proto-dots" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((each, index) => (
            <button
              key={each.key}
              type="button"
              className="proto-dots__dot"
              aria-label={each.title}
              aria-current={index === step ? "step" : undefined}
              data-done={index < step || undefined}
              tabIndex={-1}
              onClick={() => setStep(index)}
            />
          ))}
        </div>
        <div className="proto-preview__content proto-enter" key={key} ref={content}>
          <header className="proto-step-heading">
            <h1 className="proto-step-title">{title}</h1>
            <p className="proto-step-lede">{lede}</p>
          </header>
          {key === "agent" && (
            <Check
              mark={<ClaudeMark size={16} />}
              name="Claude Code"
              state={o.agent}
              found="/opt/homebrew/bin/claude"
              missing="Not found on your PATH"
              fix="npm install -g @anthropic-ai/claude-code"
              onCheck={o.checkAgent}
            />
          )}
          {key === "github" && (
            <Check
              mark={<Icon name="github" size={16} />}
              name="GitHub CLI"
              state={o.gh}
              found="alex-martin"
              missing="Not logged in"
              fix="gh auth login"
              onCheck={o.checkGh}
            />
          )}
          {key === "settings" && <Settings />}
          {key === "open" && (
            <div>
              <Button variant="primary" icon="folder-open" onClick={o.finish}>
                Open…
              </Button>
            </div>
          )}
        </div>
        <footer className="proto-preview__footer">
          {step > 0 ? (
            <Button variant="ghost" icon="arrow-left" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          ) : (
            <span />
          )}
          {step < STEPS.length - 1 && (
            <Button
              variant={check === "found" ? "primary" : "secondary"}
              onClick={() => setStep(step + 1)}
            >
              {check === "missing" ? "Continue without it" : "Continue"}
            </Button>
          )}
        </footer>
      </section>
      <section className="proto-preview__right" data-focus={key}>
        <MiniWindow
          windowLayout={o.windowLayout}
          sidebar={o.sidebar}
          agentReady={o.agent === "found"}
          pr={o.gh === "found"}
          worktree={o.folder === "newWorktree"}
        />
      </section>
    </div>
  )
}

function Shell() {
  const o = useOnboarding()
  return (
    <div className="proto-window">
      <main className="proto-card">
        <div className="proto-topbar">
          <span className="proto-lights" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {!o.finished && (
            <Button variant="ghost" size="sm" onClick={o.finish}>
              Skip setup
            </Button>
          )}
        </div>
        <Onboarding />
      </main>
    </div>
  )
}

export const VARIANTS: ReadonlyArray<Variant> = [
  {
    name: "Preview",
    Body: () => (
      <OnboardingProvider>
        <Shell />
      </OnboardingProvider>
    ),
  },
]

export function Stage({ variant }: { variant: Variant }) {
  const { Body } = variant
  return <Body />
}
