import approvalsPackage from "../../../../plugins/approvals/package.json"
import * as approvals from "../../../../plugins/approvals/src/ui.tsx"
import browserPackage from "../../../../plugins/browser/package.json"
import * as browser from "../../../../plugins/browser/src/ui.tsx"
import childSessionsPackage from "../../../../plugins/child-sessions/package.json"
import * as childSessions from "../../../../plugins/child-sessions/src/ui.tsx"
import composerPackage from "../../../../plugins/composer/package.json"
import * as composer from "../../../../plugins/composer/src/ui.tsx"
import changesPackage from "../../../../plugins/changes/package.json"
import * as changes from "../../../../plugins/changes/src/ui.tsx"
import defaultSidebarPackage from "../../../../plugins/default-sidebar/package.json"
import * as defaultSidebar from "../../../../plugins/default-sidebar/src/ui.tsx"
import defaultSidebarStyle from "../../../../plugins/default-sidebar/src/style.css?raw"
import defaultTabBarPackage from "../../../../plugins/default-tab-bar/package.json"
import * as defaultTabBar from "../../../../plugins/default-tab-bar/src/ui.tsx"
import defaultTabBarStyle from "../../../../plugins/default-tab-bar/src/style.css?raw"
import githubPackage from "../../../../plugins/github/package.json"
import * as github from "../../../../plugins/github/src/ui.tsx"
import fileIconsPackage from "../../../../plugins/file-icons/package.json"
import * as fileIcons from "../../../../plugins/file-icons/src/ui.tsx"
import filesPackage from "../../../../plugins/files/package.json"
import * as files from "../../../../plugins/files/src/ui.tsx"
import inactiveSessionsPackage from "../../../../plugins/inactive-sessions/package.json"
import * as inactiveSessions from "../../../../plugins/inactive-sessions/src/ui.tsx"
import inactiveSessionsStyle from "../../../../plugins/inactive-sessions/src/style.css?raw"
import messagesPackage from "../../../../plugins/messages/package.json"
import * as messages from "../../../../plugins/messages/src/ui.tsx"
import messagesStyle from "../../../../plugins/messages/src/style.css?raw"
import miniAppsPackage from "../../../../plugins/mini-apps/package.json"
import * as miniApps from "../../../../plugins/mini-apps/src/ui.tsx"
import pinsPackage from "../../../../plugins/pins/package.json"
import * as pins from "../../../../plugins/pins/src/ui.tsx"
import sessionsPackage from "../../../../plugins/sessions/package.json"
import * as sessions from "../../../../plugins/sessions/src/ui.tsx"
import workItemsPackage from "../../../../plugins/work-items/package.json"
import * as workItems from "../../../../plugins/work-items/src/ui.tsx"
import questionsPackage from "../../../../plugins/questions/package.json"
import * as questions from "../../../../plugins/questions/src/ui.tsx"
import quotesPackage from "../../../../plugins/quotes/package.json"
import * as quotes from "../../../../plugins/quotes/src/ui.tsx"
import terminalPackage from "../../../../plugins/terminal/package.json"
import * as terminal from "../../../../plugins/terminal/src/ui.tsx"
import toolCallsPackage from "../../../../plugins/tool-calls/package.json"
import * as toolCalls from "../../../../plugins/tool-calls/src/ui.tsx"
import transcriptLanePackage from "../../../../plugins/transcript-lane/package.json"
import * as transcriptLane from "../../../../plugins/transcript-lane/src/ui.tsx"
import usagePackage from "../../../../plugins/usage/package.json"
import * as usage from "../../../../plugins/usage/src/ui.tsx"
import workingPackage from "../../../../plugins/working/package.json"
import * as working from "../../../../plugins/working/src/ui.tsx"
import { builtinViews } from "../modules/plugin/rules/builtin-views.ts"
import type { UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"

export const builtinPlugins: ReadonlyArray<UiPluginEntry> = [
  { manifest: approvalsPackage.ivin, activate: approvals.activate },
  {
    manifest: { ...browserPackage.ivin, views: builtinViews(browserPackage.ivin.views) },
    activate: browser.activate,
  },
  { manifest: fileIconsPackage.ivin, activate: fileIcons.activate },
  {
    manifest: { ...filesPackage.ivin, views: builtinViews(filesPackage.ivin.views) },
    activate: files.activate,
  },
  {
    manifest: { ...changesPackage.ivin, views: builtinViews(changesPackage.ivin.views) },
    activate: changes.activate,
  },
  { manifest: childSessionsPackage.ivin, activate: childSessions.activate },
  { manifest: composerPackage.ivin, activate: composer.activate },
  {
    manifest: { ...defaultSidebarPackage.ivin, style: defaultSidebarStyle },
    activate: defaultSidebar.activate,
  },
  {
    manifest: { ...defaultTabBarPackage.ivin, style: defaultTabBarStyle },
    activate: defaultTabBar.activate,
  },
  { manifest: githubPackage.ivin, activate: github.activate },
  { manifest: workItemsPackage.ivin, activate: workItems.activate },
  {
    manifest: { ...inactiveSessionsPackage.ivin, style: inactiveSessionsStyle },
    activate: inactiveSessions.activate,
  },
  {
    manifest: {
      ...messagesPackage.ivin,
      views: builtinViews(messagesPackage.ivin.views),
      style: messagesStyle,
    },
    activate: messages.activate,
  },
  {
    manifest: { ...miniAppsPackage.ivin, views: builtinViews(miniAppsPackage.ivin.views) },
    activate: miniApps.activate,
  },
  { manifest: pinsPackage.ivin, activate: pins.activate },
  { manifest: questionsPackage.ivin, activate: questions.activate },
  { manifest: quotesPackage.ivin, activate: quotes.activate },
  { manifest: sessionsPackage.ivin, activate: sessions.activate },
  {
    manifest: { ...terminalPackage.ivin, views: builtinViews(terminalPackage.ivin.views) },
    activate: terminal.activate,
  },
  {
    manifest: { ...toolCallsPackage.ivin, views: builtinViews(toolCallsPackage.ivin.views) },
    activate: toolCalls.activate,
  },
  { manifest: transcriptLanePackage.ivin, activate: transcriptLane.activate },
  { manifest: usagePackage.ivin, activate: usage.activate },
  { manifest: workingPackage.ivin, activate: working.activate },
]

// The window's sidebar, tab bar and transcript right lane come from these, so every selection holds them.
const FRAME_PLUGINS = ["default-sidebar", "default-tab-bar", "transcript-lane"]

export const selectBuiltinPlugins = (...ids: ReadonlyArray<string>): ReadonlyArray<UiPluginEntry> =>
  builtinPlugins.filter(
    (entry) => FRAME_PLUGINS.includes(entry.manifest.id) || ids.includes(entry.manifest.id),
  )
