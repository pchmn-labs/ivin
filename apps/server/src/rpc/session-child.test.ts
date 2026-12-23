import { ProjectRpcs } from "@ivin/contracts/project"
import { SessionRpcs } from "@ivin/contracts/session"
import { SettingRpcs } from "@ivin/contracts/setting"
import { TabRpcs, tabKey } from "@ivin/contracts/tab"
import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { layerScripted, type ScriptedSend, type StartInput } from "@ivin/harness"
import { Effect, Fiber, Layer } from "effect"
import { existsSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test, vi } from "vitest"
import { commit, git, useClonedProjectTemplate } from "./git-fixture.ts"
import { projectHandlers } from "./handlers/project.ts"
import { sessionHandlers } from "./handlers/session.ts"
import { settingHandlers } from "./handlers/setting.ts"
import { layerTabServices, tabHandlers } from "./handlers/tab.ts"
import { transcriptHandlers } from "./handlers/transcript.ts"
import { idle, itemsOf, running, untilSession } from "./test-scripts.ts"
import { type ClientOf, newDatabase, testServerFor } from "./test-server.ts"
import { until } from "./test-waits.ts"

const ChildRpcs = ProjectRpcs.merge(SessionRpcs, SettingRpcs, TabRpcs, TranscriptRpcs)
type Client = ClientOf<typeof ChildRpcs>
const { withServer } = testServerFor(
  ChildRpcs,
  Layer.mergeAll(
    projectHandlers,
    sessionHandlers,
    settingHandlers,
    tabHandlers,
    transcriptHandlers,
  ),
  layerTabServices,
)

// About ten times the slowest test alone, whose git commands slow down in the parallel suite.
vi.setConfig({ testTimeout: 10_000 })

const clone = useClonedProjectTemplate(({ project }) => {
  writeFileSync(join(project, ".git", "info", "exclude"), ".worktrees/\n")
})

// A message ending in "work" keeps its turn running, so the agent can be asked.
const turns = [[running], [running, idle]]
const turnFor = (text: string) => (text.endsWith("work") ? 0 : 1)

const harnesses = (sent: ScriptedSend[] = [], starts: StartInput[] = []) => [
  layerScripted(turns, { turnFor }),
  layerScripted(turns, { id: "acp", turnFor, sent, starts }),
  layerScripted(turns, { id: "codex", program: { name: "codex", path: null, install: "" } }),
]

const working = (client: Client, projectPath: string) =>
  Effect.gen(function* () {
    yield* client["project.open"]({ path: projectPath })
    const session = yield* client["session.create"]({ projectPath })
    yield* client["tab.open"]({ sessionId: session.id })
    yield* client["session.sendMessage"]({
      sessionId: session.id,
      messageId: crypto.randomUUID(),
      text: "work",
    })
    return yield* until(
      client["session.list"]({ projectPath }).pipe(
        Effect.map((all) => all.find(({ id }) => id === session.id)!),
      ),
      ({ status }) => status === "working",
    )
  })

const approvalsOf = (client: Client, sessionId: string) =>
  itemsOf(client, sessionId).pipe(
    Effect.map((items) => items.flatMap((item) => (item.type === "approval" ? [item] : []))),
  )

const answerNext = (client: Client, sessionId: string, choice: string) =>
  Effect.gen(function* () {
    const approvals = yield* until(approvalsOf(client, sessionId), (all) =>
      all.some(({ decision }) => decision === null),
    )
    const open = approvals.find(({ decision }) => decision === null)!
    yield* client["session.answerApproval"]({
      sessionId,
      requestId: open.requestId,
      allow: choice !== "deny",
      choice,
    })
    return open.asked!
  })

test("an allowed child runs on the harness and options asked for, its tab after its parent's, and the two write to each other unasked, after a restart too", async () => {
  const { project } = clone()
  const db = newDatabase()
  const sent: ScriptedSend[] = []
  const starts: StartInput[] = []
  const first = await withServer(
    (client) =>
      Effect.gen(function* () {
        const parent = yield* working(client, project)
        const other = yield* client["session.create"]({ projectPath: project })
        yield* client["tab.open"]({ sessionId: other.id })
        const creating = yield* client["session.createChild"]({
          parentSessionId: parent.id,
          text: "review the work",
          harness: "acp",
          model: "scripted-large",
          permissionMode: "auto",
        }).pipe(Effect.forkChild)
        const asked = yield* answerNext(client, parent.id, "allow")
        const child = yield* Fiber.join(creating)
        yield* client["session.sendToSession"]({
          sessionId: parent.id,
          fromSessionId: child.id,
          text: "done",
        })
        const tabs = yield* client["tab.list"]({ projectPath: project })
        return { parent, other, asked, child, tabs, asks: yield* approvalsOf(client, child.id) }
      }),
    { db, harnesses: harnesses(sent, starts) },
  )

  const { parent, child, other } = first
  for (const shown of ["Scripted large", "Auto", project, "review the work"])
    expect(first.asked.detail).toContain(shown)
  expect(child).toMatchObject({ parentSessionId: parent.id, workingFolder: project })
  expect(starts[0]).toMatchObject({
    cwd: project,
    options: { model: "scripted-large", permissionMode: "auto" },
  })
  expect(sent[0]?.text).toContain(`(id ${parent.id})`)
  expect(sent[0]?.text).toMatch(/blocked[\s\S]*send_to_session[\s\S]*\n\nreview the work$/)
  expect(first.tabs.tabs.map(tabKey)).toEqual([parent.id, child.id, other.id])
  expect(first.tabs.selectedSessionId).toBe(other.id)
  expect(first.asks).toEqual([])

  const second = await withServer(
    (client) =>
      Effect.gen(function* () {
        for (const [from, to] of [
          [parent, child],
          [child, parent],
        ] as const) {
          yield* client["session.sendMessage"]({
            sessionId: from.id,
            messageId: crypto.randomUUID(),
            text: "more work",
          })
          yield* until(client["session.list"]({ projectPath: project }), (all) =>
            all.some(({ id, status }) => id === from.id && status === "working"),
          )
          yield* client["session.sendToSession"]({
            sessionId: to.id,
            fromSessionId: from.id,
            text: "hello",
          })
        }
        return [
          ...(yield* approvalsOf(client, parent.id)),
          ...(yield* approvalsOf(client, child.id)),
        ]
      }),
    { db, harnesses: harnesses() },
  )
  expect(second).toHaveLength(1)
})

test("a denied child leaves no session, tab or worktree", async () => {
  const { project } = clone()
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const parent = yield* working(client, project)
        const creating = yield* client["session.createChild"]({
          parentSessionId: parent.id,
          text: "go",
          workingFolder: { kind: "new_worktree", from: "default_branch" },
        }).pipe(Effect.flip, Effect.forkChild)
        yield* answerNext(client, parent.id, "deny")
        return {
          error: yield* Fiber.join(creating),
          sessions: yield* client["session.list"]({ projectPath: project }),
          tabs: yield* client["tab.list"]({ projectPath: project }),
        }
      }),
    { harnesses: harnesses() },
  )

  expect(outcome.error._tag).toBe("SessionCreationDenied")
  expect(outcome.sessions).toHaveLength(1)
  expect(outcome.tabs.tabs).toHaveLength(1)
  expect(existsSync(join(project, ".worktrees"))).toBe(false)
})

test("Always allow stops asking for the next child, but a child that creates one still asks", async () => {
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const parent = yield* working(client, "/p")
        const create = (parentSessionId: string) =>
          client["session.createChild"]({ parentSessionId, text: "work" })
        const creating = yield* create(parent.id).pipe(Effect.forkChild)
        yield* answerNext(client, parent.id, "always")
        const child = yield* Fiber.join(creating)
        yield* create(parent.id)
        yield* untilSession(client, child.id, ({ status }) => status === "working")
        const nested = yield* create(child.id).pipe(Effect.forkChild)
        const asked = yield* answerNext(client, child.id, "allow")
        yield* Fiber.join(nested)
        const value = yield* client["setting.get"]({ path: "agents.sessionCreation" })
        return { value, asked, parentAsks: yield* approvalsOf(client, parent.id) }
      }),
    { harnesses: harnesses() },
  )

  expect(outcome.value).toBe("allow")
  expect(outcome.parentAsks).toHaveLength(1)
  expect(outcome.asked.choices.map(({ id }) => id)).toEqual(["allow", "deny"])
})

test("a harness not installed, or an option it does not offer, fails before anything is asked", async () => {
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const parent = yield* working(client, "/p")
        const failing = (options: { harness?: "codex"; model?: string }) =>
          client["session.createChild"]({
            parentSessionId: parent.id,
            text: "go",
            ...options,
          }).pipe(Effect.flip)
        return {
          errors: [yield* failing({ harness: "codex" }), yield* failing({ model: "nope" })],
          asks: yield* approvalsOf(client, parent.id),
        }
      }),
    { harnesses: harnesses() },
  )

  expect(outcome.errors).toMatchObject([
    { _tag: "HarnessNotInstalled", harness: "codex" },
    { _tag: "RunOptionNotOffered", option: "model", value: "nope" },
  ])
  expect(outcome.asks).toEqual([])
})

test("a child's new worktree starts from the default branch of origin, or from its parent's last commit when asked", async () => {
  const { project } = clone()
  commit(project, "parent.txt")
  const [fresh, continued] = await withServer(
    (client) =>
      Effect.gen(function* () {
        const parent = yield* working(client, project)
        return yield* Effect.forEach(["default_branch", "parent_commit"] as const, (from) =>
          client["session.createChild"]({
            parentSessionId: parent.id,
            text: "go",
            workingFolder: { kind: "new_worktree", from },
          }),
        )
      }),
    { harnesses: harnesses(), settings: ['{ "agents": { "sessionCreation": "allow" } }'] },
  )

  expect(git(fresh.workingFolder, "rev-parse", "HEAD")).toBe(
    git(project, "rev-parse", "origin/main"),
  )
  expect(git(continued!.workingFolder, "rev-parse", "HEAD")).toBe(git(project, "rev-parse", "HEAD"))
})

test("a child whose worktree git cannot create fails with git's message and leaves no session", async () => {
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const parent = yield* working(client, "/p")
        const error = yield* client["session.createChild"]({
          parentSessionId: parent.id,
          text: "go",
          workingFolder: { kind: "new_worktree", from: "default_branch" },
        }).pipe(Effect.flip)
        return { error, sessions: yield* client["session.list"]({ projectPath: "/p" }) }
      }),
    { harnesses: harnesses(), settings: ['{ "agents": { "sessionCreation": "allow" } }'] },
  )

  expect(outcome.error).toMatchObject({ _tag: "WorktreeNotCreated", reason: "git" })
  expect(outcome.error).toHaveProperty("gitMessage", expect.stringMatching(/./))
  expect(outcome.sessions).toHaveLength(1)
})

test("a child's message to its archived parent fails, and reaches it once restored; one to a deleted parent fails", async () => {
  const outcome = await withServer(
    (client) =>
      Effect.gen(function* () {
        const parent = yield* working(client, "/p")
        const child = yield* client["session.createChild"]({
          parentSessionId: parent.id,
          text: "work",
        })
        const report = client["session.sendToSession"]({
          sessionId: parent.id,
          fromSessionId: child.id,
          text: "done",
        })
        yield* client["session.archive"]({ sessionId: parent.id })
        const archived = yield* Effect.flip(report)
        yield* client["session.restore"]({ sessionId: parent.id })
        yield* report
        yield* client["session.delete"]({ sessionId: parent.id })
        const deleted = yield* Effect.flip(report)
        const [left] = yield* client["session.list"]({ projectPath: "/p" })
        return { archived, deleted, child, left }
      }),
    { harnesses: harnesses(), settings: ['{ "agents": { "sessionCreation": "allow" } }'] },
  )

  expect(outcome.archived).toMatchObject({ _tag: "SessionOutOfReach", reason: "archived" })
  expect(outcome.deleted._tag).toBe("SessionNotFound")
  expect(outcome.left).toMatchObject({ id: outcome.child.id, status: "working" })
})
