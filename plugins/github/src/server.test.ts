import { readFileSync } from "node:fs"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { Json, TranscriptEvent } from "@ivin/plugin-api/server"
import { POLL_EVERY, POLL_EVERY_WHILE_PENDING, POLL_TICK } from "./rules/pr-status.ts"
import { activate } from "./server.ts"
import { fakeCtx, makeSession, startPlugin, type Start } from "./test-ctx.ts"

const fixture = (name: string) =>
  readFileSync(new URL(`./rules/fixtures/${name}`, import.meta.url), "utf8")

const PR = "https://github.com/pchmn-labs/ivin/pull/5"
const POLL = "github:prs"
const REPO = ["gh repo view", fixture("repo-view.json")] as [string, string]

const listed = (fields: Record<string, unknown> = {}) =>
  JSON.stringify([
    {
      url: PR,
      headRepositoryOwner: { login: "pchmn-labs" },
      state: "OPEN",
      isDraft: false,
      title: "Add the thing",
      updatedAt: "2026-11-01T10:00:00Z",
      ...fields,
    },
  ])

const STATUS = "gh api -i graphql"

// The status query's answer for one PR, from the fields `gh pr view --json` names.
const view = (fields: Record<string, unknown> = {}) => {
  const { statusCheckRollup, closingIssuesReferences, ...rest } = {
    state: "OPEN",
    isDraft: false,
    title: "Add the thing",
    statusCheckRollup: [{ __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" }],
    reviewDecision: "",
    mergeable: "MERGEABLE",
    mergeStateStatus: "CLEAN",
    updatedAt: "2026-11-02T10:00:00Z",
    closingIssuesReferences: [],
    ...fields,
  }
  const pullRequest = {
    ...rest,
    closingIssuesReferences: { nodes: closingIssuesReferences },
    commits: {
      nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: statusCheckRollup } } } }],
    },
  }
  return `HTTP/2.0 200 OK\nX-Ratelimit-Remaining: 4000\n\n${JSON.stringify({ data: { p0: { pullRequest } } })}`
}

// How long the status poll waits when gh reports the rate limit without GitHub's reset time.
const RATE_LIMIT_PAUSE = 5 * 60_000

const pending = [{ __typename: "CheckRun", status: "IN_PROGRESS", conclusion: null }]

const created = (output: string, command = 'gh pr create --title "x"') => [
  { type: "tool_call", toolCallId: "t1", name: "Bash", input: { command } },
  { type: "tool_result", toolCallId: "t1", output, isError: false },
]

// A session that already holds the PR as a created one, with the plugin started on it.
const withCreatedPr = async (extra: Start = {}) => {
  const session = makeSession("s1", { branch: "feat/x" })
  const plugin = await startPlugin({
    sessions: [session],
    storage: { "branch:s1": { branch: "feat/x", branches: true } },
    annotations: [
      { ns: "github", sessionId: "s1", kind: "pr", data: { url: PR, relation: "created" } },
    ],
    ...extra,
  })
  await plugin.tick("github:sweep")
  return plugin
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
})
afterEach(() => {
  vi.useRealTimers()
})

const later = (ms: number) => vi.setSystemTime(Date.now() + ms)

const isStatusRead = (call: { args: ReadonlyArray<string> }) =>
  call.args[0] === "api" && call.args.includes("graphql")

const fetches = (plugin: { calls: ReadonlyArray<{ args: ReadonlyArray<string> }> }) =>
  plugin.calls.filter(isStatusRead).length

// Runs the status poll at its pace for `ms`, as the scheduler would while the window is shown.
const tickFor = async (plugin: { tick: (key: string) => Promise<void> }, ms: number) => {
  for (let elapsed = 0; elapsed < ms; elapsed += POLL_TICK) {
    later(POLL_TICK)
    await plugin.tick(POLL)
  }
}

test("a new session's branch PR is attached with its state, and its status poll starts", async () => {
  const plugin = await startPlugin({
    replies: [REPO, ["gh pr list", listed()]],
  })
  const session = plugin.addSession("s1", { branch: "feat/x", workingFolder: "/shop/wt" })
  plugin.sessionCreated(session)
  await expect.poll(() => plugin.prAnnotations("s1").length).toBe(1)
  expect(plugin.prAnnotations("s1")[0]).toEqual({
    url: PR,
    relation: "branch",
    fromBranch: true,
    state: "open",
    title: "Add the thing",
    activityAt: "2026-11-01T10:00:00Z",
  })
  expect(plugin.pollKeys()).toContain(POLL)
  const list = plugin.calls.find((c) => c.args.includes("list"))!
  expect(list.args).toContain("feat/x")
  expect(list.options?.cwd).toBe("/shop/wt")
})

test("a branch looked up before PRs carried their branches is looked up once more, and its PR gains them", async () => {
  const plugin = await startPlugin({
    replies: [
      REPO,
      ["gh pr list", listed({ state: "MERGED", baseRefName: "main", headRefName: "feat/x" })],
    ],
    storage: { "branch:s1": { branch: "feat/x" } },
    annotations: [
      {
        ns: "github",
        sessionId: "s1",
        kind: "pr",
        data: { url: PR, relation: "branch", state: "merged" },
      },
    ],
  })
  plugin.sessionCreated(plugin.addSession("s1", { branch: "feat/x" }))
  await expect
    .poll(() => plugin.prAnnotations("s1")[0])
    .toMatchObject({ url: PR, base: "main", head: "feat/x", state: "merged" })
  await expect
    .poll(() => plugin.storage.get("branch:s1"))
    .toEqual({ branch: "feat/x", branches: true })
})

test("a branch looked up before PRs carried their branches fills each PR the session holds, not only the newest", async () => {
  const OLD = "https://github.com/pchmn-labs/ivin/pull/4"
  const [newest] = JSON.parse(listed({ baseRefName: "main", headRefName: "feat/x" }))
  const [older] = JSON.parse(
    listed({ state: "MERGED", baseRefName: "feat/below", headRefName: "feat/x" }),
  )
  const plugin = await startPlugin({
    replies: [
      REPO,
      [
        "gh pr list",
        JSON.stringify([newest, { ...older, url: OLD, updatedAt: "2026-10-01T10:00:00Z" }]),
      ],
    ],
    storage: { "branch:s1": { branch: "feat/x" } },
    annotations: [
      {
        ns: "github",
        sessionId: "s1",
        kind: "pr",
        data: { url: OLD, relation: "branch", state: "merged" },
      },
    ],
  })
  plugin.sessionCreated(plugin.addSession("s1", { branch: "feat/x" }))
  await expect
    .poll(() => plugin.prAnnotations("s1"))
    .toEqual([expect.objectContaining({ url: OLD, base: "feat/below", head: "feat/x" })])
})

test("a branch looked up before PRs carried their branches reads a held PR the branch list leaves out", async () => {
  const OLD = "https://github.com/pchmn-labs/ivin/pull/3"
  const plugin = await startPlugin({
    replies: [
      REPO,
      ["gh pr list", listed()],
      [`gh pr view ${OLD}`, JSON.stringify({ baseRefName: "feat/below", headRefName: "feat/x" })],
    ],
    storage: { "branch:s1": { branch: "feat/x" } },
    annotations: [
      {
        ns: "github",
        sessionId: "s1",
        kind: "pr",
        data: { url: OLD, relation: "branch", state: "merged" },
      },
    ],
  })
  plugin.sessionCreated(plugin.addSession("s1", { branch: "feat/x" }))
  await expect
    .poll(() => plugin.prAnnotations("s1"))
    .toEqual([
      expect.objectContaining({ url: OLD, base: "feat/below", head: "feat/x", fromBranch: true }),
    ])
})

test("a branch looked up before PRs carried their branches does not bring back a PR the user removed", async () => {
  const plugin = await startPlugin({
    replies: [REPO, ["gh pr list", listed({ baseRefName: "main", headRefName: "feat/x" })]],
    storage: { "branch:s1": { branch: "feat/x" } },
  })
  plugin.sessionCreated(plugin.addSession("s1", { branch: "feat/x" }))
  await expect
    .poll(() => plugin.storage.get("branch:s1"))
    .toEqual({ branch: "feat/x", branches: true })
  expect(plugin.prAnnotations("s1")).toEqual([])
})

test("a PR from a fork with the same branch name does not attach", async () => {
  const plugin = await startPlugin({
    replies: [REPO, ["gh pr list", listed({ headRepositoryOwner: { login: "someone" } })]],
  })
  plugin.sessionCreated(plugin.addSession("s1", { branch: "feat/x" }))
  await expect
    .poll(() => plugin.storage.get("branch:s1"))
    .toEqual({ branch: "feat/x", branches: true })
  expect(plugin.prAnnotations("s1")).toEqual([])
})

test("the default branch and no branch have no PR, and a null branch asks nothing", async () => {
  const plugin = await startPlugin({ replies: [REPO, ["gh pr list", listed()]] })
  plugin.sessionCreated(plugin.addSession("main-session", { branch: "main" }))
  plugin.sessionCreated(plugin.addSession("detached", { branch: null }))
  await expect
    .poll(() => plugin.storage.get("branch:main-session"))
    .toEqual({ branch: "main", branches: true })
  await expect
    .poll(() => plugin.storage.get("branch:detached"))
    .toEqual({ branch: null, branches: true })
  expect(plugin.annotations).toEqual([])
  expect(plugin.calls.some((c) => c.args.includes("list"))).toBe(false)
})

test("a branch is looked up again only when it changes, and a restart does not ask again", async () => {
  const plugin = await startPlugin({ replies: [REPO, ["gh pr list", listed()]] })
  const session = plugin.addSession("s1", { branch: "feat/x" })
  plugin.sessionCreated(session)
  await expect.poll(() => plugin.prAnnotations("s1").length).toBe(1)
  const lists = () => plugin.calls.filter((c) => c.args.includes("list")).length
  plugin.updateSession("s1", { title: "renamed" })
  await settle()
  expect(lists()).toBe(1)
  plugin.updateSession("s1", { branch: "feat/y" })
  await expect.poll(lists).toBe(2)

  const restarted = await startPlugin({
    sessions: [makeSession("s1", { branch: "feat/y" })],
    storage: { "branch:s1": { branch: "feat/y", branches: true } },
    replies: [REPO, ["gh pr list", listed()]],
  })
  await restarted.tick("github:sweep")
  expect(restarted.calls.some((c) => c.args.includes("list"))).toBe(false)
})

test("a session whose branch changed while ivin was closed is looked up at activation", async () => {
  const plugin = await startPlugin({
    sessions: [makeSession("s1", { branch: "feat/new" })],
    storage: { "branch:s1": { branch: "feat/old", branches: true } },
    replies: [REPO, ["gh pr list", listed()]],
  })
  await expect.poll(() => plugin.prAnnotations("s1").length).toBe(1)
})

test("a PR the agent creates with gh is attached as created and polled", async () => {
  const plugin = await startPlugin()
  const session = plugin.addSession("s1")
  for (const event of created(`Creating pull request\n${PR}\n`)) plugin.emit(session, event)
  await expect.poll(() => plugin.prAnnotations("s1").length).toBe(1)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({ url: PR, relation: "created" })
  expect(plugin.pollKeys()).toContain(POLL)
})

test("a PR the GitHub MCP tool creates is attached too", async () => {
  const plugin = await startPlugin()
  const session = plugin.addSession("s1")
  plugin.emit(session, {
    type: "tool_call",
    toolCallId: "m1",
    name: "mcp__github__create_pull_request",
    input: { title: "x" },
  })
  plugin.emit(session, {
    type: "tool_result",
    toolCallId: "m1",
    output: JSON.stringify({ html_url: PR }),
    isError: false,
  })
  await expect.poll(() => plugin.prAnnotations("s1").length).toBe(1)
})

test("a shortened tool call still adopts the PR its command creates after the cut", async () => {
  const plugin = await startPlugin()
  const session = plugin.addSession("s1")
  const command = `echo ${"x".repeat(5000)} && git push && gh pr create --fill`
  const output = `${"y".repeat(5000)}\n${PR}\n`
  plugin.emit(
    session,
    {
      type: "tool_call",
      toolCallId: "p1",
      name: "Bash",
      input: { command: command.slice(0, 4096) },
      inputSizes: [{ path: "command", size: command.length }],
    },
    { type: "tool_call", toolCallId: "p1", name: "Bash", input: { command } },
  )
  plugin.emit(
    session,
    {
      type: "tool_result",
      toolCallId: "p1",
      output: output.slice(0, 4096),
      outputSize: output.length,
      isError: false,
    },
    { type: "tool_result", toolCallId: "p1", output, isError: false },
  )
  await expect.poll(() => plugin.prAnnotations("s1").length).toBe(1)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({ url: PR, relation: "created" })
})

test("a failed stored-event read is retried before the created PR is adopted", async () => {
  const plugin = await startPlugin()
  const session = plugin.addSession("s1")
  const read = plugin.ctx.transcript.getEvent
  let failures = 1
  ;(plugin.ctx.transcript as { getEvent: typeof read }).getEvent = async (id) => {
    if (failures > 0) {
      failures--
      throw new Error("offline")
    }
    return read(id)
  }
  const command = `echo ${"x".repeat(5000)} && gh pr create --fill`
  const output = `${"y".repeat(5000)}\n${PR}\n`
  plugin.emit(
    session,
    {
      type: "tool_call",
      toolCallId: "p-retry",
      name: "Bash",
      input: { command: command.slice(0, 4096) },
      inputSizes: [{ path: "command", size: command.length }],
    },
    { type: "tool_call", toolCallId: "p-retry", name: "Bash", input: { command } },
  )
  plugin.emit(
    session,
    {
      type: "tool_result",
      toolCallId: "p-retry",
      output: output.slice(0, 4096),
      outputSize: output.length,
      isError: false,
    },
    { type: "tool_result", toolCallId: "p-retry", output, isError: false },
  )
  await expect.poll(() => plugin.prAnnotations("s1").length, { timeout: 2000 }).toBe(1)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({ url: PR, relation: "created" })
})

test("a missing stored event is not taken for the shortened preview", async () => {
  const plugin = await startPlugin()
  const session = plugin.addSession("s1")
  ;(
    plugin.ctx.transcript as {
      getEvent: (eventId: string) => Promise<TranscriptEvent | undefined>
    }
  ).getEvent = async () => undefined
  const command = `gh pr create --fill && echo ${"x".repeat(5000)}`
  const output = `${PR}\n${"y".repeat(5000)}`
  plugin.emit(session, {
    type: "tool_call",
    toolCallId: "p-gone",
    name: "Bash",
    input: { command: command.slice(0, 4096) },
    inputSizes: [{ path: "command", size: command.length }],
  })
  plugin.emit(session, {
    type: "tool_result",
    toolCallId: "p-gone",
    output: output.slice(0, 4096),
    outputSize: output.length,
    isError: false,
  })
  await settle()
  expect(plugin.prAnnotations("s1")).toHaveLength(0)
})

test("a shortened file write is not read whole, whatever its content", async () => {
  const plugin = await startPlugin()
  const session = plugin.addSession("s1")
  const getEvent = vi.spyOn(plugin.ctx.transcript, "getEvent")
  const content = `gh pr create --fill\n${"x".repeat(5000)}`
  plugin.emit(session, {
    type: "tool_call",
    toolCallId: "w1",
    name: "Write",
    input: { file_path: "/p/release.sh", content: content.slice(0, 4096) },
    inputSizes: [{ path: "content", size: content.length }],
  })
  plugin.emit(session, { type: "tool_result", toolCallId: "w1", output: PR, isError: false })
  await settle()
  expect(getEvent).not.toHaveBeenCalled()
  expect(plugin.prAnnotations("s1")).toHaveLength(0)
})

test("a push in a shortened command still speeds up the session's PR poll", async () => {
  const plugin = await withCreatedPr({ replies: [[STATUS, view()]] })
  await plugin.tick(POLL)
  const command = `echo ${"x".repeat(5000)} && git push origin feat/x`
  plugin.emit(
    makeSession("s1", { branch: "feat/x" }),
    {
      type: "tool_call",
      toolCallId: "p2",
      name: "Bash",
      input: { command: command.slice(0, 4096) },
      inputSizes: [{ path: "command", size: command.length }],
    },
    { type: "tool_call", toolCallId: "p2", name: "Bash", input: { command } },
  )
  plugin.emit(makeSession("s1", { branch: "feat/x" }), {
    type: "tool_result",
    toolCallId: "p2",
    output: "",
    isError: false,
  })
  await settle()
  plugin.reply(STATUS, view({ statusCheckRollup: [] }))
  await tickFor(plugin, POLL_TICK)
  expect(fetches(plugin)).toBe(2)
})

test("PRs the agent only reads, and a failed creation, are ignored", async () => {
  const plugin = await startPlugin()
  const session = plugin.addSession("s1")
  for (const event of created(`${PR}\n`, "gh pr view 5 --json state")) plugin.emit(session, event)
  plugin.emit(session, {
    type: "tool_call",
    toolCallId: "g",
    name: "mcp__github__get_pull_request",
    input: {},
  })
  plugin.emit(session, { type: "tool_result", toolCallId: "g", output: PR, isError: false })
  plugin.emit(session, {
    type: "tool_call",
    toolCallId: "e",
    name: "Bash",
    input: { command: "gh pr create" },
  })
  plugin.emit(session, {
    type: "tool_result",
    toolCallId: "e",
    output: `${PR}\nfailed`,
    isError: true,
  })
  await settle()
  expect(plugin.annotations).toEqual([])
})

test("the status poll writes the PR's fields and fetches more often while checks are pending", async () => {
  const plugin = await withCreatedPr({
    replies: [[STATUS, view({ statusCheckRollup: pending })]],
  })
  expect(plugin.pollKeys()).toContain(POLL)
  await plugin.tick(POLL)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({
    relation: "created",
    state: "open",
    checks: "pending",
    checkCounts: { passed: 0, failed: 0, pending: 1 },
    merge: "ready",
  })
  await tickFor(plugin, POLL_EVERY_WHILE_PENDING - POLL_TICK)
  expect(fetches(plugin)).toBe(1)
  plugin.reply(STATUS, view())
  await tickFor(plugin, POLL_TICK)
  expect(fetches(plugin)).toBe(2)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({ checks: "passing" })
  await tickFor(plugin, POLL_EVERY - POLL_TICK)
  expect(fetches(plugin)).toBe(2)
  await tickFor(plugin, POLL_TICK)
  expect(fetches(plugin)).toBe(3)
})

test("a push by the agent fetches the session's PR a few seconds later, then often for a while", async () => {
  const plugin = await withCreatedPr({ replies: [[STATUS, view()]] })
  await plugin.tick(POLL)
  plugin.emit(makeSession("s1", { branch: "feat/x" }), {
    type: "tool_call",
    toolCallId: "p1",
    name: "Bash",
    input: { command: "git push origin feat/x" },
  })
  plugin.emit(makeSession("s1", { branch: "feat/x" }), {
    type: "tool_result",
    toolCallId: "p1",
    output: "",
    isError: false,
  })
  await settle()
  plugin.reply(STATUS, view({ statusCheckRollup: [] }))
  await tickFor(plugin, POLL_TICK)
  expect(fetches(plugin)).toBe(2)
  await tickFor(plugin, POLL_EVERY_WHILE_PENDING)
  expect(fetches(plugin)).toBe(3)
})

test("a PR the agent creates after pushing is fetched often while its checks start", async () => {
  const session = makeSession("s1", { branch: "feat/x" })
  const plugin = await startPlugin({
    sessions: [session],
    storage: { "branch:s1": { branch: "feat/x", branches: true } },
    replies: [[STATUS, view({ statusCheckRollup: [] })]],
  })
  for (const event of created(`${PR}\n`)) plugin.emit(session, event)
  await settle()
  await plugin.tick(POLL)
  expect(fetches(plugin)).toBe(1)
  await tickFor(plugin, POLL_EVERY_WHILE_PENDING)
  expect(fetches(plugin)).toBe(2)
})

test("a failed push changes nothing", async () => {
  const plugin = await withCreatedPr({ replies: [[STATUS, view()]] })
  await plugin.tick(POLL)
  plugin.emit(makeSession("s1", { branch: "feat/x" }), {
    type: "tool_call",
    toolCallId: "p1",
    name: "Bash",
    input: { command: "git push" },
  })
  plugin.emit(makeSession("s1", { branch: "feat/x" }), {
    type: "tool_result",
    toolCallId: "p1",
    output: "",
    isError: true,
  })
  await settle()
  await tickFor(plugin, POLL_EVERY_WHILE_PENDING)
  expect(fetches(plugin)).toBe(1)
})

test("the first tick after the window was hidden fetches only the PRs that are due", async () => {
  const plugin = await withCreatedPr({ replies: [[STATUS, view()]] })
  await plugin.tick(POLL)
  later(3 * POLL_TICK)
  await plugin.tick(POLL)
  expect(fetches(plugin)).toBe(1)
})

test("a refresh fetches the session's PR at once, unless it was fetched less than 5 s ago", async () => {
  const plugin = await withCreatedPr({ replies: [[STATUS, view()]] })
  await plugin.tick(POLL)
  await plugin.callMethod("github.refresh", { sessionId: "s1" })
  expect(fetches(plugin)).toBe(1)
  later(5_000)
  await plugin.callMethod("github.refresh", { sessionId: "s1" })
  expect(fetches(plugin)).toBe(2)
  await plugin.callMethod("github.refresh", { sessionId: "other" })
  later(5_000)
  await plugin.callMethod("github.refresh", null)
  expect(fetches(plugin)).toBe(3)
})

test("a merged PR is written once more, then never fetched again, even after a restart", async () => {
  const plugin = await withCreatedPr({ replies: [[STATUS, view({ state: "MERGED" })]] })
  await plugin.tick(POLL)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({ state: "merged" })
  expect(plugin.pollStopped(POLL)).toBe(true)
  await plugin.tick("github:sweep")
  expect(plugin.pollStopped(POLL)).toBe(true)
  const fetches = plugin.calls.filter(isStatusRead).length

  const restarted = await startPlugin({
    sessions: [makeSession("s1", { branch: "feat/x" })],
    storage: { "branch:s1": { branch: "feat/x", branches: true } },
    annotations: [
      {
        ns: "github",
        sessionId: "s1",
        kind: "pr",
        data: { url: PR, relation: "created", state: "merged" },
      },
    ],
  })
  await restarted.tick("github:sweep")
  expect(restarted.pollKeys()).not.toContain(POLL)
  expect(fetches).toBe(1)
})

test("an unknown mergeability keeps the last known value", async () => {
  const plugin = await withCreatedPr({
    replies: [[STATUS, view({ mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" })]],
  })
  await plugin.tick(POLL)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({ merge: "conflict" })
  plugin.reply(STATUS, view({ mergeable: "UNKNOWN", mergeStateStatus: "UNKNOWN" }))
  later(POLL_EVERY)
  await plugin.tick(POLL)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({ merge: "conflict" })
})

test.each([
  [
    "gh is missing",
    new Error("spawn gh ENOENT"),
    "gh is not installed, or not on the PATH ivin reads, so the pull request's status cannot be read.",
  ],
  [
    "gh is not logged in",
    { exitCode: 4, stderr: "To get started with GitHub CLI, please run:  gh auth login" },
    "gh is not logged in. Run gh auth login.",
  ],
  [
    "the rate limit is reached",
    { exitCode: 1, stderr: "GraphQL: API rate limit already exceeded" },
    "GitHub's rate limit is reached. The status is read again at the next check.",
  ],
  [
    "GitHub cannot be reached",
    { exitCode: 1, stderr: "error connecting to api.github.com" },
    "GitHub could not be reached. The status is read again at the next check.",
  ],
  ["anything else", { exitCode: 1, stderr: "boom happened" }, "gh failed: boom happened"],
])(
  "when %s, the message is stored beside the last known fields and the next success clears it",
  async (_name, failure, message) => {
    const plugin = await withCreatedPr({
      replies: [[STATUS, view({ statusCheckRollup: pending })]],
    })
    await plugin.tick(POLL)
    plugin.reply(STATUS, failure)
    later(POLL_EVERY)
    await plugin.tick(POLL)
    expect(plugin.prAnnotations("s1")[0]).toMatchObject({ checks: "pending", error: message })
    expect(plugin.pollStopped(POLL)).toBe(false)
    plugin.reply(STATUS, view())
    later(RATE_LIMIT_PAUSE)
    await plugin.tick(POLL)
    expect(plugin.prAnnotations("s1")[0]).not.toHaveProperty("error")
    expect(plugin.prAnnotations("s1")[0]).toMatchObject({ checks: "passing" })
  },
)

test("a PR the user removed from the session is not written back, and its poll stops", async () => {
  const plugin = await withCreatedPr({ replies: [[STATUS, view()]] })
  plugin.annotations.length = 0
  await plugin.tick(POLL)
  expect(plugin.annotations).toEqual([])
  expect(plugin.pollStopped(POLL)).toBe(true)
  expect(plugin.calls.some(isStatusRead)).toBe(false)
})

const OTHER = "https://github.com/pchmn-labs/shop/pull/9"

const twoPrs = (replies: NonNullable<Start["replies"]>) =>
  startPlugin({
    sessions: [makeSession("s1"), makeSession("s2")],
    storage: {
      "branch:s1": { branch: null, branches: true },
      "branch:s2": { branch: null, branches: true },
    },
    annotations: [
      { ns: "cli", sessionId: "s1", kind: "pr", data: { url: PR, relation: "created" } },
      { ns: "cli", sessionId: "s2", kind: "pr", data: { url: OTHER, relation: "created" } },
    ],
    replies,
  })

test("the PRs due at a tick are read in one query", async () => {
  const answer = (number: number) => ({ pullRequest: { state: "OPEN", title: `PR ${number}` } })
  const plugin = await twoPrs([
    [STATUS, `HTTP/2.0 200 OK\n\n${JSON.stringify({ data: { p0: answer(5), p1: answer(9) } })}`],
  ])
  await plugin.tick("github:sweep")
  await plugin.tick(POLL)
  expect(fetches(plugin)).toBe(1)
  const query = plugin.calls.find(isStatusRead)!.args.at(-1)!
  expect(query).toContain(
    'p0: repository(owner: "pchmn-labs", name: "ivin") { pullRequest(number: 5)',
  )
  expect(query).toContain(
    'p1: repository(owner: "pchmn-labs", name: "shop") { pullRequest(number: 9)',
  )
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({ title: "PR 5", state: "open" })
  expect(plugin.prAnnotations("s2")[0]).toMatchObject({ title: "PR 9", state: "open" })
})

test("a PR GitHub does not show gets the error, and the others of its query their fields", async () => {
  const plugin = await twoPrs([
    [
      STATUS,
      {
        exitCode: 1,
        stdout: JSON.stringify({
          data: { p0: { pullRequest: null }, p1: { pullRequest: { state: "MERGED" } } },
          errors: [
            { type: "NOT_FOUND", path: ["p0", "pullRequest"], message: "Could not resolve" },
          ],
        }),
        stderr: "gh: Could not resolve",
      },
    ],
  ])
  await plugin.tick("github:sweep")
  await plugin.tick(POLL)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({
    error: "GitHub does not show this pull request to the account gh uses.",
  })
  expect(plugin.prAnnotations("s2")[0]).toMatchObject({ state: "merged" })
})

test("once GitHub's points run out, no status is read until they come back", async () => {
  const reset = Math.floor(Date.now() / 1000) + 20 * 60
  const plugin = await withCreatedPr({
    replies: [
      [
        STATUS,
        {
          exitCode: 1,
          stdout: `HTTP/2.0 200 OK\nX-Ratelimit-Remaining: 0\nX-Ratelimit-Reset: ${reset}\n\n${JSON.stringify(
            { errors: [{ type: "RATE_LIMIT", message: "API rate limit already exceeded" }] },
          )}`,
          stderr: "gh: API rate limit already exceeded",
        },
      ],
    ],
  })
  await plugin.tick(POLL)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({
    error: "GitHub's rate limit is reached. The status is read again at the next check.",
  })
  plugin.reply(STATUS, view())
  later(5_000)
  await plugin.callMethod("github.refresh", { sessionId: "s1" })
  await tickFor(plugin, 19 * 60_000)
  expect(fetches(plugin)).toBe(1)
  await tickFor(plugin, 60_000)
  expect(fetches(plugin)).toBe(2)
  expect(plugin.prAnnotations("s1")[0]).not.toHaveProperty("error")
})

test.each(["the status checks", "github.query"])(
  "when %s reach the rate limit, the other stops too",
  async (first) => {
    const reset = Math.floor(Date.now() / 1000) + 20 * 60
    const plugin = await withCreatedPr({
      replies: [
        [
          STATUS,
          `HTTP/2.0 200 OK\nX-Ratelimit-Remaining: 0\nX-Ratelimit-Reset: ${reset}\n\n{"data":{}}`,
        ],
      ],
    })
    const query = () =>
      plugin.callMethod("github.query", { projectPath: "/shop", query: "{ viewer { login } }" })
    if (first === "github.query") {
      await query()
      await tickFor(plugin, 60_000)
    } else {
      await plugin.tick(POLL)
      await expect(query()).rejects.toMatchObject({ code: "rate_limited" })
    }
    expect(fetches(plugin)).toBe(1)
  },
)

test("a link written by the CLI gets polled, and its status keeps the CLI's relation", async () => {
  const plugin = await startPlugin({
    sessions: [makeSession("s1")],
    storage: { "branch:s1": { branch: null, branches: true } },
    annotations: [
      { ns: "cli", sessionId: "s1", kind: "pr", data: { url: PR, relation: "reviewed" } },
    ],
    replies: [[STATUS, view()]],
  })
  await plugin.tick("github:sweep")
  expect(plugin.pollKeys()).toContain(POLL)
  await plugin.tick(POLL)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({ relation: "reviewed", state: "open" })
})

test("a PR several sessions hold is polled once and written on each", async () => {
  const plugin = await startPlugin({
    sessions: [makeSession("s1"), makeSession("s2")],
    storage: {
      "branch:s1": { branch: null, branches: true },
      "branch:s2": { branch: null, branches: true },
    },
    annotations: [
      { ns: "cli", sessionId: "s1", kind: "pr", data: { url: PR, relation: "created" } },
      { ns: "cli", sessionId: "s2", kind: "pr", data: { url: PR, relation: "referenced" } },
    ],
    replies: [[STATUS, view()]],
  })
  await plugin.tick("github:sweep")
  await plugin.tick("github:sweep")
  expect(plugin.pollKeys().filter((key) => key === POLL)).toHaveLength(1)
  await plugin.tick(POLL)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({ relation: "created" })
  expect(plugin.prAnnotations("s2")[0]).toMatchObject({ relation: "referenced" })
})

const citationSession = (data: Json, replies: Start["replies"]) =>
  startPlugin({
    sessions: [makeSession("s1")],
    storage: { "branch:s1": { branch: null, branches: true } },
    annotations: [{ ns: "ivin", sessionId: "s1", kind: "citation", data }],
    replies: [REPO, ...(replies ?? [])],
  })

test("a cited number that is an issue becomes a referenced issue annotation, once", async () => {
  const plugin = await citationSession({ kind: "issue", number: 12 }, [
    [
      "gh api repos/pchmn-labs/ivin/issues/12",
      JSON.stringify({ html_url: "https://github.com/pchmn-labs/ivin/issues/12" }),
    ],
  ])
  await plugin.tick("github:sweep")
  const issues = () => plugin.annotations.filter((a) => a.kind === "issue")
  expect(issues().map((a) => a.data)).toEqual([
    {
      url: "https://github.com/pchmn-labs/ivin/issues/12",
      relation: "referenced",
      role: "subject",
    },
  ])
  const citationLookups = () =>
    plugin.calls.filter((c) => c.args[0] === "api" && c.args[1]?.endsWith("/issues/12"))
  const before = citationLookups().length
  await plugin.tick("github:sweep")
  expect(citationLookups()).toHaveLength(before)
})

const ISSUE = "https://github.com/pchmn-labs/ivin/issues/12"
const issueReply = (fields: Record<string, unknown> = {}) =>
  JSON.stringify({
    number: 12,
    title: "Show issues",
    html_url: ISSUE,
    state: "open",
    updated_at: "2026-11-01T10:00:00Z",
    ...fields,
  })
const issueData = (plugin: Awaited<ReturnType<typeof startPlugin>>) =>
  plugin.annotations.filter((a) => a.kind === "issue").map((a) => a.data)

test("a cited issue gets its title and state, and is read again after ten minutes", async () => {
  const plugin = await citationSession({ kind: "issue", number: 12 }, [
    ["gh api repos/pchmn-labs/ivin/issues/12", issueReply()],
  ])
  await plugin.tick("github:sweep")
  expect(issueData(plugin)).toEqual([
    {
      url: ISSUE,
      relation: "referenced",
      role: "subject",
      title: "Show issues",
      state: "open",
      activityAt: "2026-11-01T10:00:00.000Z",
    },
  ])
  plugin.reply("gh api repos/pchmn-labs/ivin/issues/12", issueReply({ title: "Renamed" }))
  await plugin.tick("github:sweep")
  expect(issueData(plugin)[0]).toMatchObject({ title: "Show issues" })
  later(10 * 60_000)
  await plugin.tick("github:sweep")
  expect(issueData(plugin)[0]).toMatchObject({ title: "Renamed", role: "subject" })
})

test("a closed issue is never read again, and the window focus reads an open one at once", async () => {
  const plugin = await citationSession({ kind: "issue", number: 12 }, [
    ["gh api repos/pchmn-labs/ivin/issues/12", issueReply()],
  ])
  await plugin.tick("github:sweep")
  later(10_000)
  plugin.reply(
    "gh api repos/pchmn-labs/ivin/issues/12",
    issueReply({ state: "closed", state_reason: "completed" }),
  )
  await plugin.callMethod("github.refresh")
  expect(issueData(plugin)[0]).toMatchObject({ state: "completed" })
  const reads = () => plugin.calls.filter((c) => c.args[1]?.endsWith("/issues/12")).length
  const before = reads()
  later(60 * 60_000)
  await plugin.tick("github:sweep")
  await plugin.callMethod("github.refresh")
  expect(reads()).toBe(before)
})

test("a citation resolved before roles existed becomes a subject", async () => {
  const plugin = await startPlugin({
    sessions: [makeSession("s1")],
    storage: { "branch:s1": { branch: null, branches: true }, "citations:s1": [12] },
    annotations: [
      { ns: "ivin", sessionId: "s1", kind: "citation", data: { kind: "issue", number: 12 } },
      {
        ns: "github",
        sessionId: "s1",
        kind: "issue",
        data: { url: ISSUE, relation: "referenced" },
      },
    ],
    replies: [REPO, ["gh api repos/pchmn-labs/ivin/issues/12", issueReply()]],
  })
  await plugin.tick("github:sweep")
  expect(issueData(plugin)[0]).toMatchObject({ role: "subject", title: "Show issues" })
})

// Starts the plugin with its annotation reads spied on, before its first sweep.
const spyingReads = async (start: Start) => {
  const fake = fakeCtx(start)
  const list = vi.spyOn(fake.ctx.annotations, "list")
  const listAll = vi.spyOn(fake.ctx.annotations, "listAll")
  await activate(fake.ctx)
  const ofKind = (spy: typeof list, kind: string) =>
    spy.mock.calls.filter(([, called]) => called === kind).length
  return {
    ...fake,
    list: (kind: string) => ofKind(list, kind),
    listAll: (kind: string) => ofKind(listAll, kind),
  }
}

test("the poll's first tick, coming while the start's sweep runs, starts no second sweep", async () => {
  const plugin = await spyingReads({
    sessions: [makeSession("s1")],
    storage: { "branch:s1": { branch: null, branches: true } },
  })
  await plugin.tick("github:sweep")
  expect(plugin.listAll("pr")).toBe(1)
})

test("the roles of citations resolved before roles existed are given once, however often the number is cited", async () => {
  const citation = {
    ns: "ivin",
    sessionId: "s1",
    kind: "citation",
    data: { kind: "issue", number: 12 },
  }
  const plugin = await spyingReads({
    sessions: [makeSession("s1")],
    storage: { "branch:s1": { branch: null, branches: true }, "citations:s1": [12] },
    annotations: [
      citation,
      citation,
      {
        ns: "github",
        sessionId: "s1",
        kind: "issue",
        data: { url: ISSUE, relation: "referenced" },
      },
    ],
    replies: [REPO, ["gh api repos/pchmn-labs/ivin/issues/12", issueReply()]],
  })
  await plugin.tick("github:sweep")
  await plugin.tick("github:sweep")
  await plugin.tick("github:sweep")
  expect(issueData(plugin)[0]).toMatchObject({ role: "subject" })
  expect(plugin.list("pr")).toBe(1)
})

test("an issue linked from elsewhere keeps its relation and a related role when its status is read", async () => {
  const plugin = await startPlugin({
    sessions: [makeSession("s1")],
    storage: { "branch:s1": { branch: null, branches: true } },
    annotations: [
      { ns: "cli", sessionId: "s1", kind: "issue", data: { url: ISSUE, relation: "referenced" } },
    ],
    replies: [REPO, ["gh api repos/pchmn-labs/ivin/issues/12", issueReply()]],
  })
  await plugin.tick("github:sweep")
  const github = plugin.annotations.find((a) => a.ns === "github" && a.kind === "issue")
  expect(github?.data).toMatchObject({ relation: "referenced", title: "Show issues" })
  expect(github?.data).toMatchObject({ role: "related" })
})

test("a cited number that is a pull request becomes a referenced PR and is polled", async () => {
  const plugin = await citationSession({ kind: "issue", number: 5 }, [
    [
      "gh api repos/pchmn-labs/ivin/issues/5",
      JSON.stringify({ html_url: PR.replace("pull", "issues"), pull_request: { url: "x" } }),
    ],
  ])
  // gh answers a pull request's issue URL with the pull's own `html_url`.
  plugin.reply(
    "gh api repos/pchmn-labs/ivin/issues/5",
    JSON.stringify({ html_url: PR, pull_request: { url: "x" } }),
  )
  await plugin.tick("github:sweep")
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({
    url: PR,
    relation: "referenced",
    role: "subject",
  })
  expect(plugin.pollKeys()).toContain(POLL)
})

test("a citation that fails to resolve is tried again at the next sweep", async () => {
  const plugin = await citationSession({ kind: "pr", number: 5 }, [
    ["gh api", { exitCode: 1, stderr: "error connecting to api.github.com" }],
  ])
  await plugin.tick("github:sweep")
  plugin.reply("gh api", JSON.stringify({ html_url: PR, pull_request: {} }))
  await plugin.tick("github:sweep")
  expect(plugin.prAnnotations("s1")).toHaveLength(1)
})

test("an account chosen for a project gives gh its token and the agent too", async () => {
  const plugin = await startPlugin({
    sessions: [makeSession("s1", { branch: "feat/x" })],
    storage: { "account:/shop": { login: "alice" } },
    replies: [
      ["gh auth token --hostname github.com --user alice", "tok-alice\n"],
      REPO,
      ["gh pr list", listed()],
    ],
  })
  await plugin.tick("github:sweep")
  const gh = plugin.calls.filter((c) => c.program === "gh" && c.args[0] !== "auth")
  expect(gh.length).toBeGreaterThan(0)
  for (const call of gh) expect(call.options?.env).toEqual({ GH_TOKEN: "tok-alice" })
  expect(await plugin.beforeSpawn("s1")).toEqual({ env: { GH_TOKEN: "tok-alice" } })
})

test("with no account chosen, gh runs as it is and the agent's environment is left alone", async () => {
  const plugin = await startPlugin({
    sessions: [makeSession("s1", { branch: "feat/x" })],
    replies: [
      ["git -C /shop config --local ivin.githubUser", { exitCode: 1 }],
      REPO,
      ["gh pr list", listed()],
    ],
  })
  await plugin.tick("github:sweep")
  for (const call of plugin.calls.filter((c) => c.program === "gh")) {
    expect(call.options?.env).toBeUndefined()
  }
  expect(await plugin.beforeSpawn("s1")).toBeUndefined()
  expect(await plugin.beforeSpawn("unknown")).toBeUndefined()
})

const referenceSession = (replies: Start["replies"]) =>
  startPlugin({
    sessions: [makeSession("s1"), makeSession("s2")],
    storage: {
      "branch:s1": { branch: null, branches: true },
      "branch:s2": { branch: null, branches: true },
    },
    replies: [REPO, ...(replies ?? [])],
  })

test("a reference to a number runs gh once while its answer is cached, for every session of the repository", async () => {
  const plugin = await referenceSession([
    [
      "gh api repos/pchmn-labs/ivin/issues/45",
      JSON.stringify({
        number: 45,
        title: "Ideas",
        html_url: "https://github.com/pchmn-labs/ivin/issues/45",
        state: "open",
      }),
    ],
  ])
  const [first] = await Promise.all([
    plugin.callMethod("github.reference", { sessionId: "s1", number: 45 }),
    plugin.callMethod("github.reference", { sessionId: "s1", number: 45 }),
  ])
  await plugin.callMethod("github.reference", { sessionId: "s2", number: 45 })
  expect(first).toMatchObject({ kind: "issue", state: "open", repo: "pchmn-labs/ivin" })
  expect(plugin.calls.filter((c) => c.args[0] === "api")).toHaveLength(1)
})

test("a pull request URL is read from its own repository and says whether it is the session's", async () => {
  const pull = (repo: string, number: number) =>
    JSON.stringify({
      number,
      title: "Fix it",
      html_url: `https://github.com/${repo}/pull/${number}`,
      state: "open",
      pull_request: {},
    })
  const plugin = await referenceSession([
    ["gh api repos/pchmn-labs/ivin/issues/7", pull("pchmn-labs/ivin", 7)],
    ["gh api repos/acme/widgets/issues/3", pull("acme/widgets", 3)],
  ])
  expect(
    await plugin.callMethod("github.reference", {
      sessionId: "s1",
      url: "https://github.com/pchmn-labs/ivin/pull/7",
    }),
  ).toMatchObject({ kind: "pr", number: 7, otherRepository: false })
  expect(
    await plugin.callMethod("github.reference", {
      sessionId: "s1",
      url: "https://github.com/Acme/Widgets/pull/3",
    }),
  ).toMatchObject({ kind: "pr", repo: "acme/widgets", otherRepository: true })
})

test("a number the repository does not have is null, and cached too", async () => {
  const plugin = await referenceSession([
    ["gh api", { exitCode: 1, stderr: "gh: Not Found (HTTP 404)" }],
  ])
  expect(await plugin.callMethod("github.reference", { sessionId: "s1", number: 9 })).toBeNull()
  expect(await plugin.callMethod("github.reference", { sessionId: "s1", number: 9 })).toBeNull()
  expect(plugin.calls.filter((c) => c.args[0] === "api")).toHaveLength(1)
})

test("a failed lookup is not cached, so the next one runs gh again", async () => {
  const plugin = await referenceSession([
    ["gh api", { exitCode: 1, stderr: "error connecting to api.github.com" }],
  ])
  await expect(
    plugin.callMethod("github.reference", { sessionId: "s1", number: 9 }),
  ).rejects.toThrow()
  await expect(
    plugin.callMethod("github.reference", { sessionId: "s1", number: 9 }),
  ).rejects.toThrow()
  expect(plugin.calls.filter((c) => c.args[0] === "api")).toHaveLength(2)
})

test("the references list every state of the repository's issues and pull requests, newest first, once while cached", async () => {
  const open = JSON.stringify([
    { number: 7, title: "Crash on start", state: "OPEN", updatedAt: "2026-11-03T10:00:00Z" },
  ])
  const closed = JSON.stringify([
    {
      number: 6,
      title: "Old idea",
      state: "CLOSED",
      stateReason: "NOT_PLANNED",
      updatedAt: "2026-11-01T10:00:00Z",
    },
  ])
  const prs = JSON.stringify([
    { number: 9, title: "Fix the crash", state: "MERGED", updatedAt: "2026-11-04T10:00:00Z" },
  ])
  const plugin = await startPlugin({
    sessions: [makeSession("s1")],
    replies: [
      REPO,
      ["gh issue list --repo pchmn-labs/ivin --state open", open],
      ["gh issue list --repo pchmn-labs/ivin --state closed", closed],
      ["gh pr list --repo pchmn-labs/ivin --state open", "[]"],
      ["gh pr list --repo pchmn-labs/ivin --state closed", prs],
    ],
  })
  expect(await plugin.callMethod("github.references", { sessionId: "s1" })).toEqual({
    repositories: [
      {
        name: "pchmn-labs/ivin",
        items: [
          {
            number: 9,
            title: "Fix the crash",
            kind: "pr",
            state: "merged",
            notPlanned: false,
            draft: false,
            updatedAt: "2026-11-04T10:00:00Z",
            labels: [],
          },
          {
            number: 7,
            title: "Crash on start",
            kind: "issue",
            state: "open",
            notPlanned: false,
            draft: false,
            updatedAt: "2026-11-03T10:00:00Z",
            labels: [],
          },
          {
            number: 6,
            title: "Old idea",
            kind: "issue",
            state: "closed",
            notPlanned: true,
            draft: false,
            updatedAt: "2026-11-01T10:00:00Z",
            labels: [],
          },
        ],
        cut: [],
      },
    ],
  })
  await plugin.callMethod("github.references", { sessionId: "s1" })
  expect(plugin.calls.filter((c) => c.args.includes("list"))).toHaveLength(4)
})

test("a folder with no GitHub repository has no references, and a failed gh is an error", async () => {
  const plugin = await startPlugin({
    sessions: [makeSession("s1")],
    replies: [["gh repo view", { exitCode: 1, stderr: "none of the git remotes configured" }]],
  })
  expect(await plugin.callMethod("github.references", { sessionId: "s1" })).toEqual({
    repositories: [],
  })
  const other = await startPlugin({
    sessions: [makeSession("s1")],
    replies: [
      REPO,
      ["gh issue list", { exitCode: 1, stderr: "error connecting to api.github.com" }],
    ],
  })
  expect(await other.callMethod("github.references", { sessionId: "s1" })).toEqual({
    repositories: [{ name: "pchmn-labs/ivin", error: "GitHub could not be reached." }],
  })
})

test("a failed repository lookup is not run again by the sweep for a few minutes, but is when the user asks", async () => {
  const plugin = await startPlugin({
    sessions: [makeSession("s1", { branch: "feat/x" })],
    replies: [["gh repo view", { exitCode: 1, stderr: "error connecting to api.github.com" }]],
  })
  const repoViews = () => plugin.calls.filter((c) => c.args[0] === "repo").length
  await plugin.tick("github:sweep")
  await plugin.tick("github:sweep")
  expect(repoViews()).toBe(1)
  await plugin.callMethod("github.references", { sessionId: "s1" }).catch(() => undefined)
  expect(repoViews()).toBe(2)
  later(5 * 60_000)
  await plugin.tick("github:sweep")
  expect(repoViews()).toBe(3)
})

test("the sweep looks up no branch for a session whose working folder is deleted, but still polls its PR from the project's folder", async () => {
  const plugin = await startPlugin({
    sessions: [
      makeSession("s1", {
        branch: "feat/x",
        workingFolder: "/shop/wt",
        workingFolderDeleted: true,
      }),
    ],
    annotations: [
      { ns: "github", sessionId: "s1", kind: "pr", data: { url: PR, relation: "created" } },
    ],
    replies: [REPO, ["gh pr list", listed()], [STATUS, view()]],
  })
  await plugin.tick("github:sweep")
  expect(plugin.calls.filter((c) => c.args[0] === "repo" || c.args[1] === "list")).toEqual([])
  expect(plugin.pollKeys()).toContain(POLL)
  await plugin.tick(POLL)
  const viewCall = plugin.calls.find(isStatusRead)
  expect(viewCall?.options?.cwd).toBeUndefined()
})

test("a workspace project's deleted worktree polls its PR without a working folder", async () => {
  const plugin = await startPlugin({
    sessions: [
      makeSession("s1", {
        projectPath: "/shop/shop.code-workspace",
        workingFolder: "/shop/wt",
        workingFolderDeleted: true,
      }),
    ],
    annotations: [
      { ns: "github", sessionId: "s1", kind: "pr", data: { url: PR, relation: "created" } },
    ],
    replies: [[STATUS, view()]],
  })
  await plugin.tick("github:sweep")
  await plugin.tick(POLL)
  expect(plugin.calls.find(isStatusRead)?.options?.cwd).toBeUndefined()
})

test("a session whose working folder is deleted still lists the references of the folder the composer names", async () => {
  const plugin = await startPlugin({
    sessions: [makeSession("s1", { workingFolder: "/shop/wt", workingFolderDeleted: true })],
    replies: [REPO, ["gh issue list", "[]"], ["gh pr list", "[]"]],
  })
  await plugin.callMethod("github.references", {
    sessionId: "s1",
    repositoryFolders: ["/shop/api"],
  })
  const listing = plugin.calls.filter(
    (call) => call.args.includes("list") || call.args.includes("view"),
  )
  expect(listing.map((call) => call.options?.cwd)).toEqual(Array(5).fill("/shop/api"))
})

test("gh lists the references in the folder the composer names", async () => {
  const plugin = await startPlugin({
    sessions: [
      makeSession("s1", {
        projectPath: "/shop.code-workspace",
        workingFolder: "/shop.code-workspace",
      }),
    ],
    replies: [REPO, ["gh issue list", "[]"], ["gh pr list", "[]"]],
  })
  await plugin.callMethod("github.references", {
    sessionId: "s1",
    repositoryFolders: ["/shop/api"],
  })
  const listing = plugin.calls.filter(
    (call) => call.args.includes("list") || call.args.includes("view"),
  )
  expect(listing.map((call) => call.options?.cwd)).toEqual(Array(5).fill("/shop/api"))
})

test("a workspace's references come from each project folder's repository once, a failed one named", async () => {
  const repoView = (nameWithOwner: string) =>
    JSON.stringify({ owner: { login: "acme" }, defaultBranchRef: { name: "main" }, nameWithOwner })
  const plugin = await startPlugin({
    sessions: [
      makeSession("s1", {
        projectPath: "/shop.code-workspace",
        workingFolder: "/root/shop/ivin-1",
      }),
    ],
    replies: [
      ["gh issue list", "[]"],
      ["gh pr list", "[]"],
      ["[/shop/api] gh repo view", repoView("acme/api")],
      ["[/shop/api-copy] gh repo view", repoView("acme/api")],
      ["[/shop/web] gh repo view", repoView("acme/web")],
      ["[/shop/notes] gh repo view", { exitCode: 1, stderr: "not a git repository" }],
      ["[/shop/docs] gh repo view", { exitCode: 1, stderr: "error connecting to api.github.com" }],
      ["gh issue list --repo acme/api --state open", listed({ number: 3 })],
      ["gh issue list --repo acme/web --state open", listed({ number: 3 })],
    ],
  })
  const result = (await plugin.callMethod("github.references", {
    sessionId: "s1",
    repositoryFolders: ["/shop/api", "/shop/api-copy", "/shop/web", "/shop/notes", "/shop/docs"],
  })) as { repositories: ReadonlyArray<Record<string, unknown>> }
  expect(
    result.repositories.map((repository) => [
      repository.name,
      repository.error ??
        (repository.items as ReadonlyArray<{ number: number }>).map((item) => item.number),
    ]),
  ).toEqual([
    ["acme/api", [3]],
    ["acme/web", [3]],
    ["docs", "GitHub could not be reached."],
  ])
  expect(plugin.calls.filter((call) => call.args.includes("list"))).toHaveLength(8)
})

const GRAPHQL =
  "gh api -i graphql -f query=query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {"

test("the open pull requests' statuses are read by number, in batches at once, and kept while cached", async () => {
  const numbers = Array.from({ length: 30 }, (_, i) => i + 1)
  const open = JSON.stringify(
    numbers.map((number) => ({ number, title: `PR ${number}`, state: "OPEN", updatedAt: "" })),
  )
  const answer = (batch: ReadonlyArray<number>) =>
    JSON.stringify({
      data: {
        repository: Object.fromEntries(
          batch.map((number) => [
            `p${number}`,
            {
              number,
              reviewDecision: "APPROVED",
              mergeable: "MERGEABLE",
              mergeStateStatus: "CLEAN",
            },
          ]),
        ),
      },
    })
  const plugin = await startPlugin({
    sessions: [makeSession("s1")],
    replies: [
      REPO,
      ["gh pr list --repo pchmn-labs/ivin --state open", open],
      [`${GRAPHQL}\np1:`, answer(numbers.slice(0, 25))],
      [`${GRAPHQL}\np26:`, answer(numbers.slice(25))],
    ],
  })
  const result = (await plugin.callMethod("github.referenceStatuses", { sessionId: "s1" })) as {
    statuses: ReadonlyArray<{ number: number; status: unknown }>
  }
  const graphql = plugin.calls.filter((call) => call.args[0] === "api")
  expect(graphql).toHaveLength(2)
  expect(graphql[0]!.args).toContain("owner=pchmn-labs")
  expect(graphql[1]!.args.join(" ")).toContain("p26: pullRequest(number: 26)")
  expect(result.statuses).toHaveLength(30)
  expect(result.statuses[0]).toEqual({
    repository: "pchmn-labs/ivin",
    number: 1,
    status: { review: "approved", merge: "ready" },
  })
  await plugin.callMethod("github.referenceStatuses", { sessionId: "s1" })
  expect(plugin.calls.filter((call) => call.args[0] === "api")).toHaveLength(2)
})

test("the composer's statuses are not read while the account is out of points", async () => {
  const reset = Math.floor(Date.now() / 1000) + 600
  const open = JSON.stringify([{ number: 1, title: "PR", state: "OPEN", updatedAt: "" }])
  const plugin = await startPlugin({
    sessions: [makeSession("s1")],
    replies: [
      REPO,
      ["gh pr list --repo pchmn-labs/ivin --state open", open],
      [
        STATUS,
        `HTTP/2.0 200 OK\nX-Ratelimit-Remaining: 0\nX-Ratelimit-Reset: ${reset}\n\n{"data":{}}`,
      ],
    ],
  })
  await plugin.callMethod("github.query", { projectPath: "/shop", query: "{ viewer { login } }" })
  expect(await plugin.callMethod("github.referenceStatuses", { sessionId: "s1" })).toEqual({
    statuses: [],
  })
  expect(fetches(plugin)).toBe(1)
  expect(plugin.calls.filter(({ args }) => args[1] === "list")).toEqual([])
})

test("an explicit related role survives the status copy of a created issue", async () => {
  const plugin = await startPlugin({
    sessions: [makeSession("s1")],
    storage: { "branch:s1": { branch: null, branches: true } },
    annotations: [
      {
        ns: "cli",
        sessionId: "s1",
        kind: "issue",
        data: { url: ISSUE, relation: "created", role: "related" },
      },
    ],
    replies: [REPO, ["gh api repos/pchmn-labs/ivin/issues/12", issueReply()]],
  })
  await plugin.tick("github:sweep")
  const github = plugin.annotations.find((a) => a.ns === "github" && a.kind === "issue")
  expect(github?.data).toMatchObject({ relation: "created", role: "related" })
})

test("the status poll writes the issues the PR closes, and those its description only names", async () => {
  const plugin = await withCreatedPr({
    replies: [
      REPO,
      [
        STATUS,
        view({
          closingIssuesReferences: [{ number: 12, url: ISSUE }],
          body: "Closes #12. Part of #8, see #7, https://github.com/pchmn-labs/ivin/issues/9",
        }),
      ],
      [
        "gh api repos/pchmn-labs/ivin/issues/8",
        issueReply({ number: 8, html_url: ISSUE.replace("12", "8") }),
      ],
      [
        "gh api repos/pchmn-labs/ivin/issues/7",
        JSON.stringify({
          number: 7,
          title: "A PR",
          html_url: "https://github.com/pchmn-labs/ivin/pull/7",
          pull_request: {},
          state: "open",
        }),
      ],
      ["gh api repos/pchmn-labs/ivin/issues/12", issueReply()],
    ],
  })
  await plugin.tick(POLL)
  expect(plugin.prAnnotations("s1")[0]).toMatchObject({
    closes: [ISSUE],
    mentions: [
      "https://github.com/pchmn-labs/ivin/issues/9",
      "https://github.com/pchmn-labs/ivin/issues/8",
    ],
  })
})

test("a project's account that gh would read as an option is refused by the schema", async () => {
  const plugin = await startPlugin()
  const { login } = plugin.schemas.get("github.setProjectAccount")!.properties as {
    login: { pattern: string }
  }
  const pattern = new RegExp(login.pattern, "u")
  expect(pattern.test("ada-work")).toBe(true)
  expect(pattern.test("--evil")).toBe(false)
})

test.each([
  { kind: "plugin", id: "other" },
  { kind: "miniApp", id: "board" },
] as const)("a $kind cannot choose the account github.query reads as", async (caller) => {
  const plugin = await startPlugin()
  const args = { projectPath: "/shop", login: "bob" }
  await expect(plugin.callMethodAs(caller, "github.setProjectAccount", args)).rejects.toMatchObject(
    { code: "not_allowed" },
  )
  expect(await plugin.callMethod("github.projectAccount", { projectPath: "/shop" })).toEqual({
    login: null,
  })
})

test("a project given another account during a pause gets its statuses at the next check", async () => {
  const reset = Math.floor(Date.now() / 1000) + 20 * 60
  const plugin = await withCreatedPr({
    replies: [
      ["gh auth token --hostname github.com --user bob", "tok-bob\n"],
      [
        STATUS,
        `HTTP/2.0 200 OK\nX-Ratelimit-Remaining: 0\nX-Ratelimit-Reset: ${reset}\n\n{"data":{}}`,
      ],
    ],
  })
  await plugin.tick(POLL)
  await tickFor(plugin, 60_000)
  expect(fetches(plugin)).toBe(1)
  plugin.reply(STATUS, view())
  await plugin.callMethod("github.setProjectAccount", { projectPath: "/shop", login: "bob" })
  await tickFor(plugin, POLL_TICK)
  expect(fetches(plugin)).toBe(2)
})

test("a pause set by another read stops the pull request checks between two batches", async () => {
  const urls = Array.from(
    { length: 26 },
    (_, i) => `https://github.com/pchmn-labs/ivin/pull/${i + 1}`,
  )
  const plugin = await startPlugin({
    sessions: [makeSession("s1")],
    annotations: urls.map((url) => ({
      ns: "github",
      sessionId: "s1",
      kind: "pr",
      data: { url, relation: "created" },
    })),
    replies: [[STATUS, 'HTTP/2.0 200 OK\n\n{"data":{}}']],
  })
  await plugin.tick("github:sweep")
  const poll = plugin.tick(POLL)
  while (fetches(plugin) === 0) await Promise.resolve()
  const reset = Math.floor(Date.now() / 1000) + 20 * 60
  plugin.reply(
    STATUS,
    `HTTP/2.0 200 OK\nX-Ratelimit-Remaining: 0\nX-Ratelimit-Reset: ${reset}\n\n{"data":{}}`,
  )
  await plugin.callMethod("github.query", { projectPath: "/shop", query: "{ viewer { login } }" })
  await poll
  expect(fetches(plugin)).toBe(2)
})
