import { type ReactNode, useEffect, useRef } from "react"
import { Text } from "../core/components/text/text.tsx"
import { type MiniApp, isBusy } from "./model.ts"
import { AppIcon, FakePage } from "./parts.tsx"
import type { Ctx, Variant } from "./stage.tsx"

// Every take: the window opens at once, and until the mini-app answers main loads a page of its own in it.
const statusLine = (app: MiniApp): string =>
  app.state === "installing"
    ? "Installing its dependencies…"
    : app.state === "starting"
      ? app.restarts > 0
        ? `It exited. Restarting, ${app.restarts} of 3…`
        : "Starting…"
      : app.state === "untrusted"
        ? "Waiting for you to trust it, in ivin's window."
        : app.state === "failed"
          ? "It exited 3 times in a row, so ivin stopped restarting it."
          : "Stopped."

function Spin() {
  return <span className="proto-status__spin" aria-hidden="true" />
}

function Headline({ app, children }: { app: MiniApp; children?: ReactNode }) {
  const failed = app.state === "failed"
  return (
    <>
      <AppIcon app={app} size={44} />
      <Text weight="semibold">{app.name}</Text>
      <span className="proto-status__line">
        {isBusy(app) && <Spin />}
        <Text size="sm" tone={failed ? "danger" : "muted"}>
          {statusLine(app)}
          {children}
        </Text>
      </span>
    </>
  )
}

// 1. The take you picked, as it was: one line, no control.
const Plain: Variant = {
  name: "Plain",
  opens: "now",
  asksTrustInIvin: true,
  WindowBody: ({ app }) => {
    if (app.state === "running") return <FakePage app={app} />
    const where =
      app.state === "failed"
        ? " Its output is in ivin, under Mini-apps."
        : app.state === "stopped"
          ? " Start it again from ivin's Mini-apps page."
          : ""
    return (
      <div className="proto-status">
        <Headline app={app}>{where}</Headline>
      </div>
    )
  },
}

// 2. The page carries the run's output as it comes, so a slow install or a crash explains itself.
function OutputTail({ app }: { app: MiniApp }) {
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" })
  }, [app.output.length])
  const lines = app.output.slice(-40)
  return (
    <div className="proto-tail" role="log" aria-label={`${app.name} output`}>
      {lines.length === 0 ? (
        <span className="proto-faint">No output yet.</span>
      ) : (
        lines.map((line, index) => (
          <div key={index} data-error={/Error|exited/.test(line) || undefined}>
            {line}
          </div>
        ))
      )}
      <div ref={end} />
    </div>
  )
}

const LiveOutput: Variant = {
  name: "Live output",
  opens: "now",
  asksTrustInIvin: true,
  WindowBody: ({ app }) => {
    if (app.state === "running") return <FakePage app={app} />
    const showsOutput = app.state !== "untrusted" && app.output.length > 0
    return (
      <div className="proto-status" data-with-output={showsOutput || undefined}>
        <div className="proto-status__head">
          <Headline app={app} />
        </div>
        {showsOutput && <OutputTail app={app} />}
      </div>
    )
  },
}

// 3. The window keeps the page's last look, dimmed under its state, as a sleeping web page wakes up.
const LOOKED = new Set(["bundle", "deploys", "pods"])

const LastLook: Variant = {
  name: "Last look",
  opens: "now",
  asksTrustInIvin: true,
  WindowBody: ({ app }) => {
    if (app.state === "running") {
      LOOKED.add(app.id)
      return <FakePage app={app} />
    }
    if (!LOOKED.has(app.id))
      return (
        <div className="proto-status">
          <Headline app={app} />
        </div>
      )
    const failed = app.state === "failed"
    return (
      <div className="proto-look">
        <div className="proto-look__page" aria-hidden="true">
          <FakePage app={app} />
        </div>
        <div className="proto-look__label" data-tone={failed ? "danger" : undefined}>
          {isBusy(app) && <Spin />}
          <Text size="sm" tone={failed ? "danger" : "default"}>
            {statusLine(app)}
          </Text>
        </div>
      </div>
    )
  },
}

// 4. The page has buttons; main catches each click and acts in ivin, the mini-app's page never gets them.
function Actions({ ctx, app }: { ctx: Ctx; app: MiniApp }) {
  const { model } = ctx
  if (app.state === "untrusted")
    return (
      <div className="proto-status__actions">
        <button type="button" className="proto-plain-button" data-primary onClick={() => ctx.askTrust(app.id)}>
          Review in ivin
        </button>
      </div>
    )
  if (app.state === "failed")
    return (
      <div className="proto-status__actions">
        <button type="button" className="proto-plain-button" data-primary onClick={() => model.restart(app.id)}>
          Retry
        </button>
        <button type="button" className="proto-plain-button" onClick={() => ctx.showOutput(app.id)}>
          Show output in ivin
        </button>
      </div>
    )
  if (app.state === "stopped")
    return (
      <div className="proto-status__actions">
        <button type="button" className="proto-plain-button" data-primary onClick={() => model.start(app.id)}>
          Start
        </button>
      </div>
    )
  return (
    <div className="proto-status__actions">
      <button type="button" className="proto-plain-button" onClick={() => ctx.showOutput(app.id)}>
        Show output in ivin
      </button>
    </div>
  )
}

const WithButtons: Variant = {
  name: "With buttons",
  opens: "now",
  asksTrustInIvin: true,
  WindowBody: (props) => {
    const { app } = props
    if (app.state === "running") return <FakePage app={app} />
    return (
      <div className="proto-status">
        <Headline app={app} />
        <Actions ctx={props} app={app} />
      </div>
    )
  },
}

export const VARIANTS: ReadonlyArray<Variant> = [Plain, LiveOutput, LastLook, WithButtons]
