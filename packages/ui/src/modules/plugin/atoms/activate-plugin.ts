import type { Atom, AtomRegistry } from "effect/reactivity"
import { agentToolName } from "@ivin/contracts/agent-tool"
import type { ViewDeclaration } from "@ivin/contracts/plugin"
import { decodeFetchResponse, encodeFetchRequest } from "@ivin/state/plugin-fetch-wire"
import { isIconName, type UiContext, type UiPlugin } from "@ivin/plugin-api/ui"
import { viewLaunchersAtom } from "../../view/atoms/view-launchers.ts"
import { declaredViewsAtom, registeredViewsAtom } from "../../view/atoms/registered-views.ts"
import { runOpenOutsideSession, runOpenView } from "../../view/atoms/open-view.ts"
import { openViewFailure } from "../../tab/rules/sub-view-failure.ts"
import { commandHandlersAtom, commandsAtom } from "../../command/atoms/commands.ts"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { addCommandHandler } from "../../command/atoms/run-command.ts"
import { defaultKeybindingsAtom } from "../../keybinding/atoms/keybindings.ts"
import { pluginFileUrl } from "../rules/plugin-file-url.ts"
import {
  agentToolsAtom,
  completionContributionsAtom,
  contributionsAtom,
  declaredSlotsAtom,
  pluginStylesAtom,
  editorContributionsAtom,
  fileIconContributionsAtom,
  textReferencesAtom,
  sessionActionsAtom,
  transcriptActionsAtom,
  transcriptFiltersAtom,
  transcriptMarksAtom,
  messageMarksAtom,
  highlightsAtom,
} from "./contributions.ts"
import { searchPattern } from "../../transcript/rules/text-references.ts"
import { pluginFetch } from "./fetch.ts"
import { reportPluginFailureAtom } from "./report-plugin-failure.ts"

export interface UiPluginEntry {
  readonly manifest: {
    readonly id: string
    readonly name?: string
    readonly views?: ReadonlyArray<ViewDeclaration>
    readonly slots?: ReadonlyArray<string>
    // The text of its stylesheet.
    readonly style?: string
  }
  readonly activate: UiPlugin
}

export const activatePlugin = (
  registry: AtomRegistry.AtomRegistry,
  { manifest, activate }: UiPluginEntry,
  showSidebarPanel: (contributionId: string) => void,
  onFailure?: (error: unknown) => void,
): (() => void) => {
  const pluginId = manifest.id
  const removeFrom = <T extends { readonly pluginId: string | null }>(
    atom: Atom.Writable<ReadonlyArray<T>>,
  ) =>
    registry.set(
      atom,
      registry.get(atom).filter((item) => item.pluginId !== pluginId),
    )
  const reportFailure = (what: string, error: unknown) => {
    console.error(`plugin ${pluginId} ${what}`, error)
    registry.set(reportPluginFailureAtom, {
      id: pluginId,
      reason: `Its ${what} and was turned off: ${error instanceof Error ? error.message : String(error)}`,
    })
  }
  let active = true
  const removeOwn = () => {
    active = false
    removeFrom(pluginStylesAtom)
    removeFrom(declaredSlotsAtom)
    removeFrom(contributionsAtom)
    removeFrom(commandsAtom)
    removeFrom(commandHandlersAtom)
    removeFrom(defaultKeybindingsAtom)
    removeFrom(editorContributionsAtom)
    removeFrom(fileIconContributionsAtom)
    removeFrom(textReferencesAtom)
    removeFrom(transcriptActionsAtom)
    removeFrom(transcriptFiltersAtom)
    removeFrom(agentToolsAtom)
    removeFrom(sessionActionsAtom)
    removeFrom(transcriptMarksAtom)
    removeFrom(messageMarksAtom)
    removeFrom(highlightsAtom)
    removeFrom(completionContributionsAtom)
    removeFrom(declaredViewsAtom)
    removeFrom(registeredViewsAtom)
    removeFrom(viewLaunchersAtom)
  }
  if (manifest.slots !== undefined && manifest.slots.length > 0)
    registry.set(declaredSlotsAtom, [
      ...registry.get(declaredSlotsAtom),
      ...manifest.slots.map((slot) => ({ pluginId, slot })),
    ])
  if (manifest.style !== undefined)
    registry.set(pluginStylesAtom, [
      ...registry.get(pluginStylesAtom),
      { pluginId, css: manifest.style },
    ])
  const declared = manifest.views ?? []
  registry.set(declaredViewsAtom, [
    ...registry.get(declaredViewsAtom),
    ...declared.map((view) => ({ ...view, id: `${pluginId}/${view.name}`, pluginId })),
  ])

  const ctx: UiContext = {
    pluginId,
    slots: {
      add: (slot, component, options) => {
        const id = `${pluginId}/${options?.name ?? slot}`
        const current = registry.get(contributionsAtom)
        if (current.some((c) => c.id === id)) throw new Error(`Contribution ${id} already exists`)
        registry.set(contributionsAtom, [
          ...current,
          {
            id,
            pluginId,
            slot,
            component: component,
            order: options?.order ?? 0,
            replaces: options?.replaces,
            tool: options?.tool,
            title: options?.title,
            description: options?.description,
            badge: options?.badge,
            icon: options?.icon,
            command: options?.command,
          },
        ])
      },
    },
    commands: {
      register: (id, { title, run, hideInPalette, choices }) => {
        const current = registry.get(commandsAtom)
        if (current.some((c) => c.id === id)) throw new Error(`Command ${id} already exists`)
        const group = manifest.name ?? pluginId
        registry.set(commandsAtom, [
          ...current,
          { id, title, pluginId, group, ...(hideInPalette === true && { hideInPalette }) },
        ])
        if (run !== undefined || choices !== undefined)
          addCommandHandler(registry, id, run ?? (() => undefined), pluginId, choices)
      },
    },
    notify,
    fetch: async (input, init) =>
      decodeFetchResponse(
        await pluginFetch(registry, pluginId, await encodeFetchRequest(input, init)),
      ),
    keybindings: {
      add: ({ key, command, when }) =>
        registry.set(defaultKeybindingsAtom, [
          ...registry.get(defaultKeybindingsAtom),
          { key, command, when: when ?? null, pluginId },
        ]),
    },
    editorExtensions: {
      // Checked once CodeMirror has loaded, so the extension reaches the editors a moment later.
      add: (extension) => {
        void import("@ivin/plugin-api/editor").then(({ EditorState }) => {
          if (!active) return
          try {
            EditorState.create({ extensions: extension })
          } catch (error) {
            reportFailure("editor extension is invalid", error)
            return
          }
          registry.set(editorContributionsAtom, [
            ...registry.get(editorContributionsAtom),
            { pluginId, extension },
          ])
        })
      },
    },
    fileIcons: {
      // A plugin may add its icons once something it loads arrives, after it was turned off.
      add: (icon) => {
        if (!active) return
        let broken = false
        const guarded: typeof icon = (row) => {
          if (broken) return null
          try {
            return icon(row)
          } catch (error) {
            broken = true
            reportFailure("file icon function threw", error)
            return null
          }
        }
        registry.set(fileIconContributionsAtom, [
          ...registry.get(fileIconContributionsAtom),
          { pluginId, icon: guarded },
        ])
      },
    },
    textReferences: {
      add: ({ pattern, component }) => {
        if (!active) return
        const search = searchPattern(pattern)
        if (search === null) {
          reportFailure("text reference pattern matches empty text", pattern)
          return
        }
        registry.set(textReferencesAtom, [
          ...registry.get(textReferencesAtom),
          { pluginId, pattern: search, component },
        ])
      },
    },
    transcriptActions: {
      add: (action) => {
        if (!active) return
        registry.set(transcriptActionsAtom, [
          ...registry.get(transcriptActionsAtom),
          { pluginId, action },
        ])
      },
    },
    agentTools: {
      describe: (name, words) => {
        if (!active) return
        const { icon, summary } = words
        const isText = (value: unknown) => typeof value === "string" && value !== ""
        if (!isIconName(icon) || !isText(summary?.running) || !isText(summary?.done)) {
          reportFailure(
            "agent tool description is invalid",
            `${name} needs a known icon and both forms of its summary`,
          )
          return
        }
        let broken = false
        const label = (...args: Parameters<typeof words.label>) => {
          if (broken) return null
          try {
            const text: unknown = words.label(...args)
            if (typeof text !== "string") throw new Error("It returned no text")
            return text
          } catch (error) {
            broken = true
            reportFailure("agent tool label failed", error)
            return null
          }
        }
        registry.set(agentToolsAtom, [
          ...registry.get(agentToolsAtom),
          { pluginId, tool: agentToolName(`${pluginId}.${name}`), words: { ...words, label } },
        ])
      },
    },
    transcript: {
      addFilter: (filter) => {
        if (!active) return () => undefined
        let broken = false
        const remove = () => {
          const current = registry.get(transcriptFiltersAtom)
          if (!current.includes(entry)) return
          registry.set(
            transcriptFiltersAtom,
            current.filter((each) => each !== entry),
          )
        }
        const guarded: typeof filter = (item) => {
          if (broken) return "show"
          try {
            const decision = filter(item)
            return decision === "hide" || decision === "fold" ? decision : "show"
          } catch (error) {
            broken = true
            reportFailure("transcript filter threw", error)
            queueMicrotask(remove)
            return "show"
          }
        }
        const entry = { pluginId, filter: guarded }
        registry.set(transcriptFiltersAtom, [...registry.get(transcriptFiltersAtom), entry])
        return remove
      },
    },
    transcriptMarks: {
      add: (marks) => {
        if (!active) return
        registry.set(transcriptMarksAtom, [
          ...registry.get(transcriptMarksAtom),
          { pluginId, marks },
        ])
      },
    },
    messageMarks: {
      add: (marks) => {
        if (!active) return
        registry.set(messageMarksAtom, [...registry.get(messageMarksAtom), { pluginId, marks }])
      },
    },
    highlights: {
      add: (highlights) => {
        if (!active) return
        registry.set(highlightsAtom, [...registry.get(highlightsAtom), { pluginId, highlights }])
      },
    },
    sessionActions: {
      add: (action) => {
        if (!active) return
        registry.set(sessionActionsAtom, [
          ...registry.get(sessionActionsAtom),
          { pluginId, action },
        ])
      },
    },
    completions: {
      add: (use) => {
        if (!active) return
        const current = registry.get(completionContributionsAtom)
        const id = `${pluginId}/${current.filter((c) => c.pluginId === pluginId).length}`
        registry.set(completionContributionsAtom, [...current, { id, pluginId, use }])
      },
    },
    views: {
      register: (name, { component, title, detail, icon, useLive }) => {
        if (!declared.some((view) => view.name === name)) {
          console.error(`plugin ${pluginId} registered the undeclared view ${name}`)
          registry.set(reportPluginFailureAtom, {
            id: pluginId,
            reason: `It registered the view ${name}, which its manifest does not declare under ivin.views.`,
          })
          return
        }
        const id = `${pluginId}/${name}`
        const current = registry.get(registeredViewsAtom)
        if (current.some((view) => view.id === id)) throw new Error(`View ${id} already exists`)
        registry.set(registeredViewsAtom, [
          ...current,
          {
            id,
            pluginId,
            component,
            ...(title && { title }),
            ...(detail && { detail }),
            ...(icon && { icon }),
            ...(useLive && { useLive }),
          },
        ])
      },
      addLauncher: (launcher) =>
        registry.set(viewLaunchersAtom, [
          ...registry.get(viewLaunchersAtom),
          { ...launcher, pluginId },
        ]),
      open: (sessionId, view, params, options) =>
        runOpenView(registry, { sessionId, view, params, placement: options?.placement }, (error) =>
          openViewFailure(error, view),
        ),
      openOutsideSession: (view, params, options) =>
        runOpenOutsideSession(registry, { view, params, placement: options?.placement }, (error) =>
          openViewFailure(error, view),
        ),
    },
    fileUrl: (path) => pluginFileUrl(pluginId, path),
    sidebar: {
      showPanel: (name = "sidebar.panel") => showSidebarPanel(`${pluginId}/${name}`),
    },
  }

  try {
    activate(ctx)
  } catch (error) {
    console.error(`plugin ${pluginId} failed to activate`, error)
    removeOwn()
    onFailure?.(error)
  }
  return removeOwn
}
