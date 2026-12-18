import { AppCovered } from "../core/window/app-covered.ts"
import type { UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"
import { useReportWindowVisible } from "../modules/plugin/hooks/use-report-window-visible.ts"
import { CloseConfirmation } from "../modules/view/ui/close-confirmation.tsx"
import { CommandPalette } from "../modules/command/ui/command-palette.tsx"
import { MiniAppWindows } from "../modules/mini-app/ui/mini-app-windows.tsx"
import { WindowViewFrame } from "../modules/view/ui/window-view.tsx"
import { closeWindowView, windowViewAtom } from "../modules/view/atoms/window-view.ts"
import {
  RegistryContext,
  useAtom,
  useAtomMount,
  useAtomSet,
  useAtomValue,
} from "@effect/atom-react"
import { Suspense, lazy, useCallback, useContext, useEffect, useRef } from "react"
import { LoadingRows } from "../core/components/loading-rows/loading-rows.tsx"
import { notify } from "../core/components/notification/notification-manager.ts"
import { NotificationProvider } from "../core/components/notification/notification.tsx"
import { ErrorMessage } from "../core/components/error-message/error-message.tsx"
import { firstMatch, focusWhenShown } from "../shared/adapters/focus-when-shown.ts"
import { selectedProjectAtom } from "../modules/project/atoms/selected-project.ts"
import { ProjectColumn } from "../modules/project/ui/project-column.tsx"
import { ProjectRail } from "../modules/project/ui/project-rail.tsx"
import { ProjectStrip } from "../modules/project/ui/project-strip.tsx"
import { useStepProject } from "../modules/project/hooks/use-step-project.ts"
import { NoProject, OpenFolderError } from "../modules/project/ui/no-project.tsx"
import { TrustProjectDialog } from "../modules/project/ui/trust-project-dialog.tsx"
import { useReportUncaughtErrors } from "../modules/log/hooks/use-report-uncaught-errors.ts"
import { useRecordSessionVisits } from "../modules/session/hooks/use-session-history.ts"
import { archivedViewOpenAtom } from "../modules/session/atoms/archived-view.ts"
import { SessionActionDialog } from "../modules/session/ui/session-action-dialog.tsx"
import { StartSessionError } from "../modules/session/ui/start-session-error.tsx"
import { TabView } from "../modules/tab/ui/tab-view.tsx"
import { OpenSessionLives } from "../modules/tab/ui/session-lives.tsx"
import { tabTranscriptsAtom } from "../modules/transcript/atoms/tab-transcripts.ts"
import { AreaFailureBoundary, MainAreaBoundary } from "./failure-boundary.tsx"
import { StartupNotice } from "../modules/plugin/ui/startup-notice.tsx"
import { PluginsProvider } from "./plugin-host.tsx"
import { Announcements } from "../modules/transcript/ui/announcements.tsx"
import { MainTopBar } from "./main-top-bar.tsx"
import { ShellControls } from "./shell-controls.tsx"
import { SidebarTabs } from "./sidebar-tabs.tsx"
import { SESSIONS_TAB, showSidebarTab, sidebarOpenAtom, sidebarTabAtom } from "./sidebar.ts"
import { SessionCards } from "../modules/session/ui/session-card.tsx"
import { Slot } from "./slot-renderer.tsx"
import { ResizeHandle } from "../core/components/resize-handle/resize-handle.tsx"
import { moveDatabaseAside, restartServer } from "../modules/server/adapters/desktop-server.ts"
import { connectionAtom } from "../modules/server/atoms/connection.ts"
import { useCommandHandler } from "../modules/command/hooks/use-command-handler.ts"
import { KeybindingsFileProblem } from "../modules/keybinding/ui/keybindings-file-problem.tsx"
import { installInShellAtom } from "../modules/cli/atoms/install-in-shell.ts"
import {
  settingsPageOpenAtom,
  settingsSectionAtom,
} from "../modules/setting/atoms/settings-page.ts"
import { useUpdateCommands } from "../modules/update/hooks/use-update-commands.ts"
import { SettingsButton } from "../modules/setting/ui/settings-button.tsx"
import { SettingsNav } from "../modules/setting/ui/settings-nav.tsx"
import { settingsAtom } from "../modules/setting/atoms/settings.ts"
import { useApplyColorScheme } from "../modules/setting/hooks/use-color-scheme.ts"
import { useMiniAppChannel } from "../modules/mini-app/hooks/use-mini-app-channel.ts"
import { useApplySurface } from "../modules/setting/hooks/use-surface.ts"
import { useApplyWindowLayout } from "../modules/setting/hooks/use-window-layout.ts"
import "./app.css"
import { useWebLinks } from "../modules/web-page/hooks/use-web-links.ts"
import {
  onboardingRequestedAtom,
  onboardingShownAtom,
} from "../modules/onboarding/atoms/onboarding.ts"
import { SkipOnboardingButton } from "../modules/onboarding/ui/skip-onboarding-button.tsx"

// Not lazy: lazy here left the packaged app's first server requests unanswered, now and then.
import { UpdateReadyNotice } from "../modules/update/ui/update-ready-notice.tsx"

const UpdateButton = lazy(() =>
  import("../modules/update/ui/update-button.tsx").then((m) => ({ default: m.UpdateButton })),
)
const Onboarding = lazy(() =>
  import("../modules/onboarding/ui/onboarding.tsx").then((m) => ({ default: m.Onboarding })),
)
const SettingsPage = lazy(() =>
  import("../modules/setting/ui/settings-page.tsx").then((m) => ({ default: m.SettingsPage })),
)

const CARD_MIN = 240
const CARD_MAX = 480
const BOTTOM_MIN = 96
const BOTTOM_MAX_SHARE = 0.7

const ARCHIVED_FOCUS_TARGETS = [
  ".iv-archived-session-list__rows button",
  ".iv-archived-session-list button",
]

// `plugins` replaces the built-in plugins the server lists, for a test that has no bundles to import.
export function App({ plugins }: { plugins?: ReadonlyArray<UiPluginEntry> } = {}) {
  const connection = useAtomValue(connectionAtom)
  const { layout } = useAtomValue(settingsAtom).sidebar
  const windowLayout = useApplyWindowLayout()
  useApplySurface()
  useApplyColorScheme()
  useMiniAppChannel()
  const current = useAtomValue(selectedProjectAtom)
  const [sidebarOpen, setSidebarOpen] = useAtom(sidebarOpenAtom)
  const registry = useContext(RegistryContext)
  const projectPath = current?.path ?? null

  const toggleSidebar = useCallback(() => setSidebarOpen((open) => !open), [setSidebarOpen])
  useRecordSessionVisits()
  useAtomMount(tabTranscriptsAtom)
  useReportUncaughtErrors()
  useReportWindowVisible()
  useWebLinks()
  useCommandHandler("sidebar.toggle", toggleSidebar, projectPath !== null)
  const { step } = useStepProject()
  useCommandHandler("project.next", () => step(1), projectPath !== null)
  useCommandHandler("project.previous", () => step(-1), projectPath !== null)
  const setArchivedOpen = useAtomSet(archivedViewOpenAtom)
  useCommandHandler(
    "session.showArchived",
    () => {
      setSidebarOpen(true)
      setArchivedOpen(true)
      // The menu that ran it may be gone with the main bar's controls, taking the focus with it.
      focusWhenShown(() => firstMatch(document, ARCHIVED_FOCUS_TARGETS))
    },
    projectPath !== null,
  )
  const [settingsOpen, setSettingsOpen] = useAtom(settingsPageOpenAtom)
  const windowView = useAtomValue(windowViewAtom)
  const focusBeforeSettings = useRef<HTMLElement | null>(null)
  // The `window` view opens from anywhere, so the window remembers its last focus instead.
  const lastFocus = useRef<HTMLElement | null>(null)
  const openSettings = async () => {
    if (registry.get(settingsPageOpenAtom)) return
    const covering = registry.get(windowViewAtom) !== null
    if (!(await closeWindowView(registry))) return
    const focused = document.activeElement
    // The window view's own focus goes with it.
    focusBeforeSettings.current = covering
      ? lastFocus.current
      : focused instanceof HTMLElement
        ? focused
        : null
    setSettingsOpen(true)
  }
  useUpdateCommands()
  useCommandHandler("settings.open", () => void openSettings())
  useCommandHandler("cli.installInShell", () => {
    registry.set(settingsSectionAtom, "commandLine")
    void openSettings().then(() => registry.set(installInShellAtom, undefined))
  })
  const closeSettings = useCallback(() => setSettingsOpen(false), [setSettingsOpen])
  useCommandHandler("settings.close", closeSettings, settingsOpen)
  useEffect(() => {
    if (settingsOpen) return
    focusBeforeSettings.current?.focus()
    focusBeforeSettings.current = null
  }, [settingsOpen])
  const rememberFocus = (event: { target: EventTarget }) => {
    if (event.target instanceof HTMLElement) lastFocus.current = event.target
  }
  const windowViewShown = windowView !== null
  useEffect(() => {
    if (!windowViewShown && !registry.get(settingsPageOpenAtom)) lastFocus.current?.focus()
  }, [windowViewShown, registry])
  const onboardingShown = useAtomValue(onboardingShownAtom) && !settingsOpen
  const setOnboardingRequested = useAtomSet(onboardingRequestedAtom)
  useCommandHandler("onboarding.show", () => setOnboardingRequested(true))
  const covered = settingsOpen || windowViewShown || onboardingShown
  useCommandHandler(
    "sidebar.showSessions",
    () => showSidebarTab(registry, SESSIONS_TAB, { focus: true }),
    projectPath !== null,
  )
  useCommandHandler(
    "sidebar.focus",
    () => {
      if (!registry.get(archivedViewOpenAtom))
        return showSidebarTab(registry, registry.get(sidebarTabAtom), { focus: true })
      setSidebarOpen(true)
      focusWhenShown(() => firstMatch(document, ARCHIVED_FOCUS_TARGETS))
    },
    projectPath !== null,
  )

  const serverLost = (connection.state === "failed" || connection.state === "restarting") && (
    <div className="iv-app__alert">
      <ErrorMessage
        message={connection.text}
        {...(connection.canMoveDatabaseAside
          ? {
              action: {
                label: "Move it aside and start fresh",
                onSelect: () =>
                  void moveDatabaseAside().then((problem) => {
                    if (problem !== null) notify({ message: problem })
                  }),
              },
              onRetry: () => void restartServer(),
            }
          : connection.canRestart && {
              action: { label: "Restart", onSelect: () => void restartServer() },
            })}
      />
    </div>
  )

  return (
    <NotificationProvider>
      <UpdateReadyNotice />
      <PluginsProvider {...(plugins !== undefined && { plugins })} fallback={serverLost || null}>
        <SessionCards>
          <AppCovered value={covered}>
            {current === null || projectPath === null ? (
              <div
                className="iv-app iv-app--empty"
                data-window-layout={windowLayout}
                hidden={covered}
                onFocus={rememberFocus}
              >
                <main className="iv-app__main">
                  <MainTopBar projectPath={null} controls={null} />
                  {serverLost}
                  <StartupNotice />
                  <OpenFolderError />
                  <TrustProjectDialog />
                  <KeybindingsFileProblem />
                  <NoProject />
                </main>
              </div>
            ) : (
              <div
                className="iv-app"
                data-window-layout={windowLayout}
                data-sidebar={sidebarOpen ? "open" : "closed"}
                hidden={covered}
                onFocus={rememberFocus}
              >
                {sidebarOpen && (
                  <aside className="iv-app__card" aria-label="Projects and sessions">
                    <div className="iv-app__card-top" data-testid="sidebar-top-row">
                      <ShellControls
                        project={current}
                        sidebarOpen={sidebarOpen}
                        onToggleSidebar={toggleSidebar}
                        covered={covered}
                        history={windowLayout !== "panels"}
                      />
                    </div>
                    <div className="iv-app__card-body" data-layout={layout}>
                      {layout === "rail" && (
                        <ProjectRail
                          end={
                            <>
                              <Suspense fallback={null}>
                                <UpdateButton compact />
                              </Suspense>
                              <SettingsButton />
                            </>
                          }
                        />
                      )}
                      <ProjectColumn project={current}>
                        {(head) => <SidebarTabs start={head.start} end={head.end} />}
                      </ProjectColumn>
                    </div>
                    <div className="iv-app__bottom">
                      <ResizeHandle
                        label="Resize the bottom panel"
                        edge="top"
                        property="--iv-sidebar-bottom-height"
                        name="sidebar-bottom"
                        min={BOTTOM_MIN}
                        max={(element) =>
                          (element.parentElement?.clientHeight ?? 0) * BOTTOM_MAX_SHARE
                        }
                      />
                      <div className="iv-app__bottom-scroll">
                        <Slot slot="sidebar.bottom" props={{}} />
                      </div>
                    </div>
                    {layout === "strip" && (
                      <ProjectStrip
                        end={
                          <>
                            <Suspense fallback={null}>
                              <UpdateButton />
                            </Suspense>
                            <SettingsButton />
                          </>
                        }
                      />
                    )}
                    <ResizeHandle
                      label="Resize the sidebar"
                      edge="right"
                      property="--iv-card-width"
                      name="sidebar"
                      min={CARD_MIN}
                      max={() => CARD_MAX}
                    />
                  </aside>
                )}
                <main className="iv-app__main">
                  <MainTopBar
                    projectPath={projectPath}
                    covered={covered}
                    history={sidebarOpen && windowLayout === "panels"}
                    controls={
                      sidebarOpen
                        ? null
                        : { project: current, sidebarOpen, onToggleSidebar: toggleSidebar }
                    }
                  />
                  {serverLost}
                  <StartupNotice />
                  <OpenFolderError />
                  <TrustProjectDialog />
                  <StartSessionError projectPath={projectPath} />
                  <KeybindingsFileProblem />
                  <MainAreaBoundary projectPath={projectPath}>
                    <TabView projectPath={projectPath} />
                  </MainAreaBoundary>
                </main>
                <SessionActionDialog />
                <Announcements projectPath={projectPath} />
                <Slot slot="window.overlay" props={{}} />
              </div>
            )}
            {windowView !== null && !settingsOpen && !onboardingShown && (
              <AreaFailureBoundary>
                <WindowViewFrame view={windowView} windowLayout={windowLayout} />
              </AreaFailureBoundary>
            )}
            <CloseConfirmation />
            <OpenSessionLives />
            <MiniAppWindows />
            <CommandPalette />
            {onboardingShown && (
              <div className="iv-app iv-app--empty" data-window-layout={windowLayout}>
                <main className="iv-app__main">
                  <MainTopBar projectPath={null} controls={null} end={<SkipOnboardingButton />} />
                  {serverLost}
                  <AreaFailureBoundary>
                    <Suspense fallback={<LoadingRows label="Loading" />}>
                      <Onboarding />
                    </Suspense>
                  </AreaFailureBoundary>
                </main>
              </div>
            )}
            {settingsOpen && (
              // Focusable, so a click on the page keeps the keyboard in its area.
              <div
                className="iv-app"
                data-window-layout={windowLayout}
                data-keybinding-area="settings"
                tabIndex={-1}
              >
                <aside className="iv-app__card" aria-label="Settings">
                  <div className="iv-app__card-top" />
                  <SettingsNav onClose={closeSettings} />
                  <ResizeHandle
                    label="Resize the sidebar"
                    edge="right"
                    property="--iv-card-width"
                    name="sidebar"
                    min={CARD_MIN}
                    max={() => CARD_MAX}
                  />
                </aside>
                <main className="iv-app__main">
                  <MainTopBar projectPath={null} controls={null} />
                  {serverLost}
                  <AreaFailureBoundary>
                    <Suspense fallback={<LoadingRows label="Loading" />}>
                      <SettingsPage />
                    </Suspense>
                  </AreaFailureBoundary>
                </main>
              </div>
            )}
          </AppCovered>
        </SessionCards>
      </PluginsProvider>
    </NotificationProvider>
  )
}
