import { useEffect, useRef } from "react"
import { Icon } from "../core/components/icon/icon.tsx"
import { Text } from "../core/components/text/text.tsx"
import { type MiniApp, PERMISSION_WORDS, SESSIONS, STATE_WORDS, isBusy } from "./model.ts"

const HUES: Record<string, number> = { pods: 1, deploys: 3, flags: 2, bundle: 0, signups: 4 }

export function AppIcon({ app, size = 20 }: { app: MiniApp; size?: number }) {
  return (
    <span
      className="proto-app-icon"
      style={{ width: size, height: size, background: `var(--iv-project-hue-${HUES[app.id] ?? 0})` }}
      aria-hidden="true"
    >
      {app.name[0]}
    </span>
  )
}

export function StateDot({ app }: { app: MiniApp }) {
  return (
    <span
      className="proto-dot"
      data-state={isBusy(app) ? "busy" : app.state}
      data-edit={app.editFrom !== null || undefined}
      role="img"
      aria-label={STATE_WORDS[app.state]}
    />
  )
}

export function Output({ app, grow = false }: { app: MiniApp; grow?: boolean }) {
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" })
  }, [app.output.length])
  return (
    <div className="proto-output" data-grow={grow || undefined} role="log" aria-label={`${app.name} output`}>
      {app.output.length === 0 ? (
        <span className="proto-faint">No output yet.</span>
      ) : (
        app.output.map((line, index) => (
          <div
            key={index}
            data-error={/Error|exited/.test(line) || undefined}
          >
            {line}
          </div>
        ))
      )}
      <div ref={end} />
    </div>
  )
}

export function scopeWords(app: MiniApp) {
  return app.scope === "user" ? "~/.ivin/apps" : ".ivin/apps"
}

export function displayWords(app: MiniApp) {
  return app.display === "background" ? "Background" : app.display === "window" ? "Window" : "Page"
}

export function editWords(app: MiniApp) {
  const session = SESSIONS.find((s) => s.id === app.editFrom)
  return session ? `Edit mode from ${session.folder}` : null
}

export function TrustBody({ app }: { app: MiniApp }) {
  return (
    <div className="proto-trust-body">
      <Text size="sm" tone="muted">
        {app.changed
          ? "Its files changed since you trusted it. Until you trust this version, ivin does not run it."
          : "This project ships a mini-app. ivin runs its process on your machine."}
      </Text>
      <div className="proto-trust-perms">
        <Text size="xs" tone="faint" weight="medium">
          It may ask ivin to
        </Text>
        {app.permissions.length === 0 ? (
          <Text size="sm" tone="muted">
            Nothing: it declares no permission.
          </Text>
        ) : (
          <ul>
            {app.permissions.map((permission) => (
              <li key={permission}>
                <Text size="sm">{PERMISSION_WORDS[permission]}</Text>
                <Text size="xs" tone="faint" mono>
                  {permission}
                </Text>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Text size="sm" tone="muted">
        Its process reads your files and the network like any program, whatever it declares.
      </Text>
    </div>
  )
}

const ROWS: Record<string, ReadonlyArray<ReadonlyArray<string>>> = {
  pods: [
    ["api-7c9f4d-xk2lp", "Running", "0", "2d"],
    ["api-7c9f4d-q8w1m", "Running", "1", "2d"],
    ["worker-5b8d7-zz9tq", "CrashLoopBackOff", "14", "3h"],
    ["web-64f8c-mn3rd", "Running", "0", "6h"],
    ["redis-0", "Running", "0", "12d"],
  ],
  signups: [
    ["Northwind Labs", "4 seats", "09:41"],
    ["Ferro & Co", "12 seats", "09:27"],
    ["Okapi Studio", "2 seats", "09:12"],
  ],
  flags: [
    ["new-composer", "On", "Léa M."],
    ["worktree-sweep", "Off", "Sam K."],
    ["acp-provider", "On", "Ana R."],
  ],
  bundle: [
    ["main", "412 kB", "+3 kB"],
    ["transcript", "188 kB", "−1 kB"],
    ["code-view", "620 kB", "+0 kB"],
  ],
  deploys: [],
}

// Stands for the mini-app's own page, drawn by its own process in a web page.
export function FakePage({ app }: { app: MiniApp }) {
  return (
    <div className="proto-fake">
      <div className="proto-fake__head">
        <strong>{app.name}</strong>
        <span>{app.description}</span>
      </div>
      <table>
        <tbody>
          {(ROWS[app.id] ?? []).map((row) => (
            <tr key={row[0]}>
              {row.map((cell, index) => (
                <td key={index} data-bad={cell === "CrashLoopBackOff" || undefined}>
                  {cell}
                </td>
              ))}
              {app.id === "pods" && (
                <td>
                  <button type="button">{app.editFrom ? "Restart" : "Logs"}</button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Starting({ app }: { app: MiniApp }) {
  return (
    <div className="proto-starting">
      <Icon name="loader" size={16} />
      <Text size="sm" tone="muted" shimmer>
        {app.state === "installing" ? "Installing its dependencies…" : `Starting ${app.name}…`}
      </Text>
    </div>
  )
}
