import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { Button } from "../core/components/button/button.tsx"
import { CodeBlock } from "../core/components/code-block/code-block.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { Text } from "../core/components/text/text.tsx"

export type CheckState = "checking" | "found" | "missing"
export type FolderChoice = "checkout" | "newWorktree"
export type WindowLayout = "panels" | "plane"
export type SidebarLayout = "strip" | "rail"

interface Onboarding {
  readonly agent: CheckState
  readonly gh: CheckState
  readonly folder: FolderChoice
  readonly windowLayout: WindowLayout
  readonly sidebar: SidebarLayout
  readonly finished: boolean
  readonly checkAgent: () => void
  readonly checkGh: () => void
  readonly setFolder: (value: FolderChoice) => void
  readonly setWindowLayout: (value: WindowLayout) => void
  readonly setSidebar: (value: SidebarLayout) => void
  readonly finish: () => void
}

const agentStartsMissing = new URLSearchParams(location.search).get("agent") === "missing"
const CHECK_MS = 700

const OnboardingContext = createContext<Onboarding | null>(null)
export const useOnboarding = () => useContext(OnboardingContext)!

// The first check gives `first`, every later one finds it, as after the user fixed it.
function useCheck(first: CheckState) {
  const [state, setState] = useState<CheckState>("checking")
  const runs = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const run = () => {
    setState("checking")
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setState(runs.current === 0 ? first : "found")
      runs.current++
    }, CHECK_MS)
  }
  useEffect(() => {
    run()
    return () => clearTimeout(timer.current)
  }, [])
  return [state, run] as const
}

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [agent, checkAgent] = useCheck(agentStartsMissing ? "missing" : "found")
  const [gh, checkGh] = useCheck("missing")
  const [folder, setFolder] = useState<FolderChoice>("checkout")
  const [windowLayout, setWindowLayout] = useState<WindowLayout>("plane")
  const [sidebar, setSidebar] = useState<SidebarLayout>("strip")
  const [finished, setFinished] = useState(false)
  return (
    <OnboardingContext.Provider
      value={{
        agent,
        gh,
        folder,
        windowLayout,
        sidebar,
        finished,
        checkAgent,
        checkGh,
        setFolder,
        setWindowLayout,
        setSidebar,
        finish: () => setFinished(true),
      }}
    >
      {children}
    </OnboardingContext.Provider>
  )
}

function StatusIcon({ state }: { state: CheckState }) {
  if (state === "checking") return <Icon name="loader" size={14} label="Checking" />
  return (
    <span className="proto-health" data-health={state}>
      <Icon
        name={state === "found" ? "circle-check" : "triangle-alert"}
        size={14}
        label={state === "found" ? "Ready" : "Needs you"}
      />
    </span>
  )
}

export function Check({
  mark,
  name,
  state,
  found,
  missing,
  fix,
  onCheck,
}: {
  mark: ReactNode
  name: string
  state: CheckState
  found: string
  missing: string
  fix: string
  onCheck: () => void
}) {
  return (
    <div className="proto-step">
      <div className="proto-check" data-state={state}>
        <span className="proto-check__mark">{mark}</span>
        <div className="proto-check__body">
          <Text weight="semibold">{name}</Text>
          {state === "checking" ? (
            <Text size="sm" tone="faint" shimmer>
              Checking…
            </Text>
          ) : state === "found" ? (
            <Text size="sm" tone="muted" mono>
              {found}
            </Text>
          ) : (
            <Text size="sm" tone="attention">
              {missing}
            </Text>
          )}
        </div>
        <StatusIcon state={state} />
      </div>
      {state === "missing" && (
        <div className="proto-fix">
          <CodeBlock text={fix} />
          <div>
            <Button variant="secondary" size="sm" icon="restart" onClick={onCheck}>
              Check again
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export function MiniWindow({
  windowLayout,
  sidebar,
  agentReady,
  pr,
  worktree,
}: {
  windowLayout: WindowLayout
  sidebar: SidebarLayout
  agentReady: boolean
  pr: boolean
  worktree: boolean
}) {
  return (
    <span className="proto-mini" data-window={windowLayout} data-sidebar={sidebar} aria-hidden="true">
      <span className="proto-mini__side">
        <span className="proto-mini__top">
          <span className="proto-mini__lights">
            <i />
            <i />
            <i />
          </span>
        </span>
        <span className="proto-mini__body">
          <span className="proto-mini__rail">
            <i data-hue="0" />
            <i data-hue="1" />
            <i data-hue="2" />
          </span>
          <span className="proto-mini__list">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="proto-mini__row" data-current={i === 0 || undefined}>
                <span className="proto-mini__dot" data-ready={(i === 0 && agentReady) || undefined} />
                <span className="proto-mini__bar" />
                {pr && i < 2 && <span className="proto-mini__pr" />}
              </span>
            ))}
          </span>
        </span>
        <span className="proto-mini__strip">
          <i data-hue="0" />
          <i data-hue="1" />
          <i data-hue="2" />
        </span>
      </span>
      <span className="proto-mini__main">
        <span className="proto-mini__tabs">
          <span className="proto-mini__tab" />
          {worktree && <span className="proto-mini__branch" />}
        </span>
        <span className="proto-mini__chat">
          <span className="proto-mini__bubble" />
          <span className="proto-mini__line" />
          <span className="proto-mini__line proto-mini__line--short" />
          <span className="proto-mini__composer" />
        </span>
      </span>
    </span>
  )
}
