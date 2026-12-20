import { DateTime, Effect, PubSub } from "effect"
import type { RpcGroup } from "effect/rpc"
import type { Rpcs } from "@ivin/contracts/rpcs"
import type { Annotation, AnnotationChange, AnnotationTarget } from "@ivin/contracts/annotation"
import { ProjectNotOpen, type Project } from "@ivin/contracts/project"
import {
  SessionNotFound,
  type Harness,
  type HarnessRunOptions,
  type Session,
  type SessionChange,
} from "@ivin/contracts/session"
import { defaultSettings, type UserSettings } from "@ivin/contracts/setting"
import { tabKey, type ProjectTabs, type Tab } from "@ivin/contracts/tab"
import type { TranscriptItem, TranscriptItemChange } from "@ivin/contracts/transcript"
import type { UserKeybindings } from "@ivin/contracts/keybinding"
import type { Worktree } from "@ivin/contracts/worktree"
import { fakeRunOptions } from "./run-options.ts"
import { makeFileStore } from "./file-store.ts"
import type { FakeServer } from "./types.ts"

export type RpcHandlers = RpcGroup.HandlersFrom<RpcGroup.Rpcs<typeof Rpcs>>

export interface FakeOptions {
  readonly project?: Pick<Project, "path" | "name" | "lastOpenedAt"> &
    Partial<Pick<Project, "folders" | "workspace">>
  readonly harness?: Harness
  readonly runOptions?: HarnessRunOptions
  // Other harnesses the server runs, after `harness`; a null `runOptions` is one not installed.
  readonly otherHarnesses?: ReadonlyArray<{
    readonly id: Harness
    readonly runOptions: HarnessRunOptions | null
  }>
}

export interface StoredImage {
  id: string
  sessionId: string
  bytes: number
  sentAt: number
  deleted: boolean
}

export const makeState = (options: FakeOptions) => {
  const harness = options.harness ?? "claude"
  const runOptions = options.runOptions ?? fakeRunOptions
  const state = {
    harness,
    runOptions,
    harnesses: [{ id: harness, runOptions }, ...(options.otherHarnesses ?? [])],
    projects: (options.project
      ? [{ folders: [options.project.path], workspace: false, ...options.project }]
      : []) as Array<Project>,
    selectedPath: options.project?.path ?? null,
    tabs: new Array<Tab>(),
    // The selected tab's `tabKey` per project.
    selectedTab: new Map<string, string | null>(),
    sessions: new Map<string, Session>(),
    transcripts: new Map<string, Array<TranscriptItem>>(),
    pubsub: Effect.runSync(PubSub.unbounded<TranscriptItemChange>()),
    sessionChanges: Effect.runSync(PubSub.unbounded<SessionChange>()),
    annotations: new Map<string, Annotation>(),
    annotationChanges: Effect.runSync(PubSub.unbounded<AnnotationChange>()),
    userKeybindings: { keybindings: [], problem: null } as UserKeybindings,
    userSettings: { settings: defaultSettings, problem: null } as UserSettings,
    storedImages: new Map<string, StoredImage>(),
    worktrees: [] as Array<Worktree>,
    worktreeFailure: null as string | null,
    file: makeFileStore(),
    clock: 1_000,
    nextId: 1,
    // Set by `makeFakeServer` once the server is built; handlers read the flags tests set on it.
    fake: undefined as unknown as FakeServer,
  }

  const tick = () => DateTime.makeUnsafe((state.clock += 1_000))
  const itemsOf = (sessionId: string) => {
    const items = state.transcripts.get(sessionId) ?? []
    state.transcripts.set(sessionId, items)
    return items
  }
  const publish = (item: TranscriptItem) => {
    itemsOf(item.sessionId).push(item)
    Effect.runSync(PubSub.publish(state.pubsub, { type: "upsert", item }))
  }
  const saveSession = (changed: Session) => {
    const before = state.sessions.get(changed.id)
    const session =
      before && before.status !== changed.status
        ? {
            ...changed,
            statusChangedAt: tick(),
            unseen:
              (changed.status === "idle" || changed.status === "failed") &&
              (before.unseen ||
                before.status === "working" ||
                before.status === "waiting" ||
                before.status === "in_background"),
          }
        : changed
    state.sessions.set(session.id, session)
    const change: SessionChange =
      session.archivedAt === null
        ? { _tag: "changed", session }
        : { _tag: "removed", sessionId: session.id, projectPath: session.projectPath }
    Effect.runSync(PubSub.publish(state.sessionChanges, change))
    return session
  }
  const existing = (sessionId: string) =>
    Effect.suspend(() => {
      const session = state.sessions.get(sessionId)
      return session ? Effect.succeed(session) : Effect.fail(new SessionNotFound({ sessionId }))
    })
  const withSession = <A>(sessionId: string, run: () => A) =>
    Effect.suspend(() =>
      state.sessions.has(sessionId)
        ? Effect.succeed(run())
        : Effect.fail(new SessionNotFound({ sessionId })),
    )
  const projectOr = <A>(path: string, run: () => A) =>
    Effect.suspend(() =>
      state.projects.some((p) => p.path === path)
        ? Effect.succeed(run())
        : Effect.fail(new ProjectNotOpen({ path })),
    )

  const tabsOf = (projectPath: string) =>
    state.tabs.filter((tab) => tab.projectPath === projectPath)
  const projectTabs = (projectPath: string): ProjectTabs => {
    const bar = tabsOf(projectPath)
    const selected = bar.find((tab) => tabKey(tab) === state.selectedTab.get(projectPath))
    return {
      projectPath,
      tabs: bar,
      selectedSessionId: selected?.kind === "session" ? selected.sessionId : null,
      selectedPage: selected?.kind === "page" ? selected.page : null,
    }
  }
  const removeTabOf = (projectPath: string, key: string) => {
    const index = tabsOf(projectPath).findIndex((tab) => tabKey(tab) === key)
    state.tabs = state.tabs.filter(
      (tab) => !(tab.projectPath === projectPath && tabKey(tab) === key),
    )
    if (index >= 0 && state.selectedTab.get(projectPath) === key) {
      const rest = tabsOf(projectPath)
      const next = rest[index] ?? rest[index - 1]
      state.selectedTab.set(projectPath, next === undefined ? null : tabKey(next))
    }
    return index >= 0
  }
  const removeTab = (session: Session) => removeTabOf(session.projectPath, session.id)

  const sameTarget = (a: AnnotationTarget, b: AnnotationTarget) =>
    JSON.stringify(a) === JSON.stringify(b)
  const annotationsOf = (target: AnnotationTarget) =>
    [...state.annotations.values()].filter((annotation) => sameTarget(annotation.target, target))
  const removeAnnotation = (annotation: Annotation) => {
    state.annotations.delete(annotation.id)
    Effect.runSync(
      PubSub.publish(state.annotationChanges, {
        _tag: "removed",
        id: annotation.id,
        target: annotation.target,
      }),
    )
  }

  return Object.assign(state, {
    tick,
    itemsOf,
    publish,
    saveSession,
    existing,
    withSession,
    projectOr,
    tabsOf,
    projectTabs,
    removeTabOf,
    removeTab,
    sameTarget,
    annotationsOf,
    removeAnnotation,
  })
}

export type FakeState = ReturnType<typeof makeState>
