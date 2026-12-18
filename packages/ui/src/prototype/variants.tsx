import { useEffect, useSyncExternalStore } from "react"
import "../core/components/notification/notification.css"
import { Button, IconButton } from "../core/components/button/button.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { Text } from "../core/components/text/text.tsx"
import { isBusy, stateLine } from "./model.ts"
import { AppIcon, FakePage, Output, StateDot } from "./parts.tsx"
import { type Ctx, TabPage, type Variant } from "./stage.tsx"

// 1. The window shows the page and nothing else; ivin's window carries the wait, the trust and the failure.
const WhenReady: Variant = {
  name: "When ready",
  opens: "ready",
  asksTrustInIvin: true,
  WindowBody: ({ app }) =>
    app.state === "running" ? <FakePage app={app} /> : <div className="proto-appwin__blank" />,
  MainOverlay: (ctx) => {
    const { model, pending, showWindow, setPending, showOutput } = ctx
    useEffect(() => {
      for (const id of pending) if (model.get(id).state === "running") showWindow(id)
    })
    if (pending.length === 0) return null
    const drop = (id: string) => setPending((all) => all.filter((each) => each !== id))
    return (
      <div className="proto-toasts">
        {pending.map((id) => {
          const app = model.get(id)
          const failed = app.state === "failed"
          return (
            <div key={id} className="iv-notification proto-toast" data-failed={failed || undefined}>
              <div className="iv-notification__content">
                <span className="iv-notification__icon">
                  {failed ? <Icon name="circle-alert" size={16} /> : <Icon name="loader" size={16} />}
                </span>
                <span className="iv-notification__message">
                  {failed ? (
                    <>
                      {app.name} could not start. It exited 3 times in a row.
                    </>
                  ) : (
                    <>
                      Opening {app.name} in a window…
                      <span className="proto-toast__sub">{stateLine(app)}</span>
                    </>
                  )}
                </span>
                {failed && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      drop(id)
                      showOutput(id)
                    }}
                  >
                    Show output
                  </Button>
                )}
                <IconButton
                  icon="x"
                  label={failed ? "Close" : `Cancel opening ${app.name}`}
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    drop(id)
                    if (!failed) model.stop(id)
                  }}
                />
              </div>
            </div>
          )
        })}
      </div>
    )
  },
}

// 2. The window opens at once on a plain page main draws: no ivin control, only what is going on.
const StatusPage: Variant = {
  name: "Status page",
  opens: "now",
  asksTrustInIvin: true,
  WindowBody: ({ app }) => {
    if (app.state === "running") return <FakePage app={app} />
    const line =
      app.state === "installing"
        ? "Installing its dependencies…"
        : app.state === "starting"
          ? app.restarts > 0
            ? `It exited. Restarting, ${app.restarts} of 3…`
            : "Starting…"
          : app.state === "untrusted"
            ? "Waiting for you to trust it, in ivin's window."
            : app.state === "failed"
              ? "It exited 3 times in a row, so ivin stopped restarting it. Its output is in ivin, under Mini-apps."
              : "Stopped. Start it again from ivin's Mini-apps page."
    return (
      <div className="proto-status">
        <AppIcon app={app} size={44} />
        <Text weight="semibold">{app.name}</Text>
        <span className="proto-status__line" data-tone={app.state === "failed" ? "danger" : undefined}>
          {isBusy(app) && <span className="proto-status__spin" aria-hidden="true" />}
          <Text size="sm" tone={app.state === "failed" ? "danger" : "muted"}>
            {line}
          </Text>
        </span>
      </div>
    )
  },
}

const outputOpen = new Set<string>()
const listeners = new Set<() => void>()
let version = 0
const toggleOutput = (id: string) => {
  if (outputOpen.has(id)) outputOpen.delete(id)
  else outputOpen.add(id)
  version++
  for (const listener of listeners) listener()
}
const useOutputOpen = (id: string) => {
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => version,
  )
  return outputOpen.has(id)
}

// 3. ivin draws the window's title bar and every state the tab has; only the page below is the mini-app's.
const IvinFrame: Variant = {
  name: "ivin frame",
  opens: "now",
  asksTrustInIvin: false,
  TitleBar: ({ app, model, openApp, closeWindow }: Ctx & { app: Ctx["model"]["apps"][number] }) => {
    const open = useOutputOpen(app.id)
    return (
      <div className="proto-frame-bar">
        <AppIcon app={app} size={16} />
        <Text size="sm" weight="medium">
          {app.name}
        </Text>
        <StateDot app={app} />
        <Text size="xs" tone="faint">
          {stateLine(app)}
        </Text>
        <span className="proto-grow" />
        <IconButton
          icon="restart"
          label={`Restart ${app.name}`}
          size="sm"
          disabled={app.state === "untrusted" || app.state === "stopped"}
          onClick={() => model.restart(app.id)}
        />
        <IconButton
          icon="panel-bottom"
          label="Output"
          size="sm"
          aria-pressed={open}
          onClick={() => toggleOutput(app.id)}
        />
        <IconButton
          icon="tabs"
          label="Move to a tab"
          size="sm"
          onClick={() => {
            closeWindow(app.id)
            openApp(app.id, "tab")
          }}
        />
      </div>
    )
  },
  WindowBody: (props) => {
    const open = useOutputOpen(props.app.id)
    return (
      <div className="proto-frame-body">
        <div className="proto-frame-body__page">
          <TabPage ctx={props} app={props.app} />
        </div>
        {open && props.app.state !== "failed" && (
          <div className="proto-frame-body__output">
            <Output app={props.app} grow />
          </div>
        )}
      </div>
    )
  },
}

export const VARIANTS: ReadonlyArray<Variant> = [WhenReady, StatusPage, IvinFrame]
