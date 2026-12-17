import { useState } from "react"
import { ActionSheet } from "../core/components/action-sheet/action-sheet.tsx"
import { Button, IconButton } from "../core/components/button/button.tsx"
import { Dialog } from "../core/components/dialog/dialog.tsx"
import { ErrorMessage } from "../core/components/error-message/error-message.tsx"
import { Icon } from "../core/components/icon/icon.tsx"
import { ListRow } from "../core/components/list-row/list-row.tsx"
import { ListSection } from "../core/components/list-section/list-section.tsx"
import { type CoreMenuItem, Menu } from "../core/components/menu/menu.tsx"
import { QuickPick } from "../core/components/quick-pick/quick-pick.tsx"
import { Text } from "../core/components/text/text.tsx"
import { type MiniApp, type Model, SESSIONS, isBusy, isUp, stateLine } from "./model.ts"
import {
  AppIcon,
  FakePage,
  Output,
  Starting,
  StateDot,
  TrustBody,
  displayWords,
  editWords,
  scopeWords,
} from "./parts.tsx"
import type { Ctx, Variant } from "./stage.tsx"

const FULL_TRUST_HINT =
  "“Trust all changes”: every change to this project's plugins and mini-apps runs at once, including one that arrives with a git pull. Only for a project you control."

const lastError = (app: MiniApp) =>
  [...app.output].reverse().find((line) => /Error/.test(line)) ?? "Its process exited."

function TrustSheet({ app, ctx }: { app: MiniApp; ctx: Ctx }) {
  const trust = () => {
    ctx.model.trust(app.id)
    ctx.openApp(app.id)
  }
  return (
    <ActionSheet
      tone="attention"
      icon="triangle-alert"
      title={app.changed ? `“${app.name}” changed in this project` : `Run “${app.name}” from this project?`}
      hint={FULL_TRUST_HINT}
      actions={
        <>
          <Button variant="secondary" onClick={trust}>
            Trust this version
          </Button>
          <Button variant="primary" onClick={trust}>
            Trust all changes
          </Button>
        </>
      }
    >
      <TrustBody app={app} />
    </ActionSheet>
  )
}

function sessionItems(model: Model, app: MiniApp): ReadonlyArray<CoreMenuItem> {
  return [
    { heading: "Edit mode from a session's folder" },
    ...SESSIONS.map((session) => ({
      label: session.title,
      hint: session.folder,
      checked: app.editFrom === session.id,
      onSelect: () => {
        model.stop(app.id)
        setTimeout(() => model.start(app.id, session.id), 120)
      },
    })),
    ...(app.editFrom === null
      ? []
      : [
          "separator" as const,
          {
            label: "Leave edit mode",
            onSelect: () => {
              model.stop(app.id)
              setTimeout(() => model.start(app.id), 120)
            },
          },
        ]),
  ]
}

function EditPick({
  app,
  model,
  open,
  onOpenChange,
}: {
  app: MiniApp
  model: Model
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [query, setQuery] = useState("")
  return (
    <QuickPick
      open={open}
      onOpenChange={onOpenChange}
      label={`Run ${app.name} in edit mode`}
      placeholder={`Run “${app.name}” in edit mode from a session's folder…`}
      query={query}
      onQueryChange={setQuery}
      items={SESSIONS.filter((s) => s.title.toLowerCase().includes(query.toLowerCase())).map((s) => ({
        id: s.id,
        label: s.title,
        detail: s.folder,
        leading: <span className="proto-dot" data-state={s.status === "working" ? "busy" : s.status === "waiting" ? "untrusted" : "stopped"} />,
      }))}
      onPick={(id) => {
        onOpenChange(false)
        model.stop(app.id)
        setTimeout(() => model.start(app.id, id), 120)
      }}
    />
  )
}

/* ---------- Ledger: one list, a detail pane beside it ---------- */

function LedgerList(ctx: Ctx) {
  const { model } = ctx
  const [chosen, setChosen] = useState("deploys")
  const [picking, setPicking] = useState(false)
  const app = model.get(chosen)
  const groups = [
    { label: "This project", apps: model.apps.filter((a) => a.scope === "project") },
    { label: "Yours", apps: model.apps.filter((a) => a.scope === "user") },
  ]
  return (
    <div className="proto-ledger">
      <div className="proto-ledger__list">
        {groups.map((group) => (
          <ListSection key={group.label} label={group.label} count={group.apps.length}>
            {group.apps.map((each) => (
              <ListRow
                key={each.id}
                leading={<AppIcon app={each} />}
                title={each.name}
                subtitle={
                  <span className="proto-inline" data-tone={each.state}>
                    <StateDot app={each} />
                    {stateLine(each)}
                  </span>
                }
                meta={<Text size="xs" tone="faint">{displayWords(each)}</Text>}
                selected={each.id === chosen}
                attention={each.state === "untrusted"}
                onSelect={() => setChosen(each.id)}
              />
            ))}
          </ListSection>
        ))}
      </div>
      <section className="proto-ledger__detail" aria-label={app.name}>
        <header className="proto-detail-head">
          <AppIcon app={app} size={32} />
          <div className="proto-grow">
            <Text size="lg" weight="semibold">
              {app.name}
            </Text>
            <Text size="sm" tone="muted">
              {app.description}
            </Text>
            <Text size="xs" tone="faint" mono>
              {scopeWords(app)}/{app.id} · {displayWords(app)}
            </Text>
          </div>
        </header>
        {app.state === "untrusted" ? (
          <TrustSheet app={app} ctx={ctx} />
        ) : (
          <>
            <div className="proto-actions">
              <Button variant="primary" icon="arrow-right" onClick={() => ctx.openApp(app.id)}>
                Open
              </Button>
              {isUp(app) ? (
                <Button variant="secondary" icon="stop" onClick={() => model.stop(app.id)}>
                  Stop
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => model.start(app.id)}>
                  Start
                </Button>
              )}
              <Button variant="secondary" icon="restart" disabled={!isUp(app) && app.state !== "failed"} onClick={() => model.restart(app.id)}>
                Restart
              </Button>
              {app.scope === "project" && (
                <Button variant="ghost" icon="pencil" onClick={() => setPicking(true)}>
                  Edit mode…
                </Button>
              )}
            </div>
            <div className="proto-inline proto-state-line" data-tone={app.state}>
              <StateDot app={app} />
              <Text size="sm">{stateLine(app)}</Text>
              {editWords(app) && (
                <Text size="sm" tone="muted">
                  · {editWords(app)}
                </Text>
              )}
            </div>
            {app.state === "failed" && (
              <ErrorMessage message={lastError(app)} onRetry={() => model.restart(app.id)} />
            )}
            <Text size="xs" tone="faint" weight="medium">
              Output
            </Text>
            <Output app={app} grow />
          </>
        )}
      </section>
      <EditPick app={app} model={model} open={picking} onOpenChange={setPicking} />
    </div>
  )
}

function LedgerApp({ app, ...ctx }: Ctx & { app: MiniApp }) {
  if (app.state === "untrusted")
    return (
      <div className="proto-center">
        <div className="proto-center__sheet">
          <TrustSheet app={app} ctx={ctx} />
        </div>
      </div>
    )
  if (isBusy(app)) return <Starting app={app} />
  if (app.state === "failed")
    return (
      <div className="proto-center">
        <div className="proto-center__sheet proto-stack">
          <ErrorMessage message={`${app.name} failed after ${app.restarts} restarts.`} onRetry={() => ctx.model.restart(app.id)} />
          <Output app={app} />
        </div>
      </div>
    )
  if (app.state === "stopped")
    return (
      <div className="proto-center">
        <Button variant="primary" icon="send" onClick={() => ctx.model.start(app.id)}>
          Start {app.name}
        </Button>
      </div>
    )
  return <FakePage app={app} />
}

/* ---------- Launcher: a grid of cards, questions in dialogs ---------- */

function LauncherList(ctx: Ctx) {
  const { model } = ctx
  const [outputOf, setOutputOf] = useState<string | null>(null)
  const shown = outputOf === null ? null : model.get(outputOf)
  const groups = [
    { label: "This project", apps: model.apps.filter((a) => a.scope === "project") },
    { label: "Yours · ~/.ivin/apps", apps: model.apps.filter((a) => a.scope === "user") },
  ]
  return (
    <div className="proto-launcher">
      {groups.map((group) => (
        <section key={group.label}>
          <Text as="p" size="xs" tone="faint" weight="medium">
            {group.label}
          </Text>
          <div className="proto-grid">
            {group.apps.map((app) => (
              <article key={app.id} className="proto-tile" data-state={app.state}>
                <button type="button" className="proto-tile__open" onClick={() => ctx.openApp(app.id)}>
                  <AppIcon app={app} size={32} />
                  <Text weight="semibold">{app.name}</Text>
                  <Text size="sm" tone="muted" lines={2}>
                    {app.description}
                  </Text>
                </button>
                <footer className="proto-tile__foot">
                  <span className="proto-inline" data-tone={app.state}>
                    <StateDot app={app} />
                    <Text size="xs" tone={app.state === "failed" ? "danger" : "muted"}>
                      {app.editFrom ? "Edit mode" : stateLine(app)}
                    </Text>
                  </span>
                  {app.state === "failed" ? (
                    <Button size="sm" variant="ghost" onClick={() => setOutputOf(app.id)}>
                      Output
                    </Button>
                  ) : (
                    <Text size="xs" tone="faint">
                      {displayWords(app)}
                    </Text>
                  )}
                </footer>
                <span className="proto-tile__menu">
                  <Menu
                    align="end"
                    trigger={<IconButton icon="ellipsis" label={`${app.name} actions`} size="sm" />}
                    items={[
                      { label: "Open", onSelect: () => ctx.openApp(app.id) },
                      { label: "Open in its own window", onSelect: () => ctx.openApp(app.id), disabled: app.state === "untrusted" },
                      "separator",
                      isUp(app)
                        ? { label: "Stop", onSelect: () => model.stop(app.id) }
                        : { label: "Start", onSelect: () => model.start(app.id), disabled: app.state === "untrusted" },
                      { label: "Restart", onSelect: () => model.restart(app.id), disabled: !isUp(app) && app.state !== "failed" },
                      { label: "Show output", onSelect: () => setOutputOf(app.id) },
                      ...(app.scope === "project" && app.state !== "untrusted"
                        ? ["separator" as const, ...sessionItems(model, app)]
                        : []),
                    ]}
                  />
                </span>
              </article>
            ))}
          </div>
        </section>
      ))}
      {shown && (
        <Dialog
          open
          onOpenChange={(open) => !open && setOutputOf(null)}
          title={`${shown.name} output`}
          description={stateLine(shown)}
          actions={
            <>
              <Button variant="ghost" onClick={() => setOutputOf(null)}>
                Close
              </Button>
              <Button variant="primary" icon="restart" onClick={() => model.restart(shown.id)}>
                Restart
              </Button>
            </>
          }
        >
          <Output app={shown} />
        </Dialog>
      )}
    </div>
  )
}

function LauncherTrust({ app, onDone, ...ctx }: Ctx & { app: MiniApp; onDone: () => void }) {
  const trust = () => {
    ctx.model.trust(app.id)
    onDone()
    ctx.openApp(app.id)
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onDone()}
      title={app.changed ? `“${app.name}” changed in this project` : `Run “${app.name}” from this project?`}
      actions={
        <>
          <Button variant="ghost" onClick={onDone}>
            Not now
          </Button>
          <Button variant="secondary" onClick={trust}>
            Trust this version
          </Button>
          <Button variant="primary" onClick={trust}>
            Trust all changes
          </Button>
        </>
      }
    >
      <TrustBody app={app} />
      <Text as="p" size="xs" tone="faint">
        {FULL_TRUST_HINT}
      </Text>
    </Dialog>
  )
}

function LauncherApp({ app, ...ctx }: Ctx & { app: MiniApp }) {
  if (isBusy(app)) return <Starting app={app} />
  if (app.state === "failed")
    return (
      <div className="proto-center">
        <div className="proto-center__sheet proto-stack">
          <ErrorMessage message={`${app.name} failed after ${app.restarts} restarts: ${lastError(app)}`} onRetry={() => ctx.model.restart(app.id)} />
        </div>
      </div>
    )
  if (app.state !== "running")
    return (
      <div className="proto-center">
        <Button variant="primary" icon="send" onClick={() => ctx.model.start(app.id)}>
          Start {app.name}
        </Button>
      </div>
    )
  return <FakePage app={app} />
}

/* ---------- In place: the mini-app's tab carries its controls and its output ---------- */

function InPlaceList(ctx: Ctx) {
  const groups = [
    { label: "This project", apps: ctx.model.apps.filter((a) => a.scope === "project") },
    { label: "Yours", apps: ctx.model.apps.filter((a) => a.scope === "user") },
  ]
  return (
    <div className="proto-plain-list">
      {groups.map((group) => (
        <ListSection key={group.label} label={group.label} count={group.apps.length}>
          {group.apps.map((app) => (
            <ListRow
              key={app.id}
              leading={<AppIcon app={app} />}
              title={app.name}
              subtitle={app.description}
              meta={
                <span className="proto-inline" data-tone={app.state}>
                  <StateDot app={app} />
                  <Text size="xs" tone={app.state === "failed" ? "danger" : "muted"}>
                    {stateLine(app)}
                  </Text>
                </span>
              }
              attention={app.state === "untrusted"}
              onSelect={() => ctx.openApp(app.id)}
            />
          ))}
        </ListSection>
      ))}
    </div>
  )
}

function InPlaceApp({ app, ...ctx }: Ctx & { app: MiniApp }) {
  const { model } = ctx
  const [output, setOutput] = useState(false)
  const failed = app.state === "failed"
  return (
    <div className="proto-inplace">
      <div className="proto-toolbar">
        <span className="proto-inline" data-tone={app.state}>
          <StateDot app={app} />
          <Text size="sm">{stateLine(app)}</Text>
        </span>
        {app.editFrom !== null && (
          <span className="proto-chip">
            <Icon name="pencil" size={12} />
            {SESSIONS.find((s) => s.id === app.editFrom)!.folder}
          </span>
        )}
        <span className="proto-grow" />
        {app.state !== "untrusted" && (
          <>
            {isUp(app) ? (
              <IconButton icon="stop" label="Stop" size="sm" onClick={() => model.stop(app.id)} />
            ) : (
              <IconButton icon="send" label="Start" size="sm" onClick={() => model.start(app.id)} />
            )}
            <IconButton icon="restart" label="Restart" size="sm" onClick={() => model.restart(app.id)} />
            {!failed && (
              <IconButton
                icon="panel-bottom"
                label="Output"
                size="sm"
                aria-pressed={output}
                onClick={() => setOutput(!output)}
              />
            )}
            <Menu
              align="end"
              trigger={<IconButton icon="ellipsis" label="More" size="sm" />}
              items={[
                { label: "Open in its own window", onSelect: () => {} },
                ...(app.scope === "project" ? ["separator" as const, ...sessionItems(model, app)] : []),
              ]}
            />
          </>
        )}
      </div>
      <div className="proto-inplace__body">
        {app.state === "untrusted" && (
          <>
            <div className="proto-ghost-page" aria-hidden="true" />
            <div className="proto-docked">
              <TrustSheet app={app} ctx={ctx} />
            </div>
          </>
        )}
        {isBusy(app) && <Starting app={app} />}
        {app.state === "running" && <FakePage app={app} />}
        {app.state === "stopped" && (
          <div className="proto-center">
            <Text size="sm" tone="muted">
              Stopped. Start it from the bar above.
            </Text>
          </div>
        )}
        {failed && (
          <div className="proto-failed">
            <ErrorMessage message={`It exited ${app.restarts} times in a row, so ivin stopped restarting it.`} onRetry={() => model.restart(app.id)} />
            <Output app={app} grow />
          </div>
        )}
      </div>
      {output && !failed && app.state !== "untrusted" && (
        <div className="proto-drawer">
          <Output app={app} grow />
        </div>
      )}
    </div>
  )
}

export const VARIANTS: ReadonlyArray<Variant> = [
  { name: "Ledger", ListPage: LedgerList, AppPage: LedgerApp },
  { name: "Launcher", ListPage: LauncherList, AppPage: LauncherApp, TrustDialog: LauncherTrust },
  { name: "In place", ListPage: InPlaceList, AppPage: InPlaceApp },
]
