import { AnnotationRpcs } from "@ivin/contracts/annotation"
import { layerHarnesses, layerScripted } from "@ivin/harness"
import { Layer } from "effect"
import { expect, test } from "vitest"
import { listAnnotations } from "../modules/annotation/usecases/list-annotations.ts"
import { createSession } from "../modules/session/usecases/create-session.ts"
import { cliServerFor, runCli } from "./cli-server.ts"
import { annotationHandlers } from "./handlers/annotation.ts"
import { layerSessionServices } from "./handlers/session.ts"

const { withCliServer } = cliServerFor(
  AnnotationRpcs,
  annotationHandlers,
  layerSessionServices.pipe(Layer.provideMerge(layerHarnesses([layerScripted([])]))),
)

const url = "https://github.com/o/r/pull/1"

// The tests may themselves run in an ivin session's agent, hence the empty IVIN_SESSION_ID.
// Each element of `runs` is one call of ivin; "$SESSION" and "$OTHER" stand for the sessions' ids.
const link = (runs: readonly (readonly string[])[], env: Record<string, string> = {}) =>
  withCliServer(async (socketPath, run) => {
    const session = await run(createSession("/p"))
    const other = await run(createSession("/p"))
    const resolve = (value: string) =>
      value.replace("$SESSION", session.id).replace("$OTHER", other.id)
    const results = []
    for (const args of runs) {
      results.push(
        await runCli(
          ["link", ...args.map(resolve)],
          Object.fromEntries(
            Object.entries({ IVIN_SOCKET: socketPath, IVIN_SESSION_ID: "", ...env }).map(
              ([k, v]) => [k, resolve(v)],
            ),
          ),
        ),
      )
    }
    return {
      results,
      last: results.at(-1)!,
      session: await run(listAnnotations({ _tag: "session", sessionId: session.id }, null)),
      other: await run(listAnnotations({ _tag: "session", sessionId: other.id }, null)),
    }
  })

test("from a session's agent, ivin link stores a pr annotation on that session", async () => {
  const run = await link([[url, "--as", "referenced"]], { IVIN_SESSION_ID: "$SESSION" })

  expect(run.last.code).toBe(0)
  expect(run.session).toMatchObject([
    { ns: "cli", kind: "pr", data: { url, relation: "referenced" } },
  ])
  expect(run.other).toEqual([])
}, 10_000)

test("the URL is stored without what follows the pull request's number", async () => {
  const run = await link([[`${url}/files?w=1`, "--as", "created"]], { IVIN_SESSION_ID: "$SESSION" })

  expect(run.last.code).toBe(0)
  expect(run.session).toMatchObject([{ data: { url, relation: "created" } }])
}, 10_000)

test("linking the same pull request again with another relation updates its annotation", async () => {
  const run = await link(
    [
      [url, "--as", "referenced"],
      [`${url}/commits`, "--as", "reviewed"],
    ],
    { IVIN_SESSION_ID: "$SESSION" },
  )

  expect(run.results.map((result) => result.code)).toEqual([0, 0])
  expect(run.session).toMatchObject([{ data: { url, relation: "reviewed" } }])
}, 10_000)

test("--session links to that session", async () => {
  const run = await link([[url, "--as", "created", "--session", "$OTHER"]], {
    IVIN_SESSION_ID: "$SESSION",
  })

  expect(run.last.code).toBe(0)
  expect(run.other).toHaveLength(1)
  expect(run.session).toEqual([])
}, 10_000)

test("a URL that is neither a pull request nor an issue says what is expected and exits 2", async () => {
  const env = { IVIN_SESSION_ID: "$SESSION" }
  const repo = await link([["https://github.com/o/r", "--as", "created"]], env)
  const none = await link([["--as", "created"]], env)

  expect(repo.last.code).toBe(2)
  expect(repo.last.stderr).toContain("is not the URL of a pull request or an issue")
  expect(repo.last.stderr).toContain("/-/merge_requests/<number>")
  expect(none.last.code).toBe(2)
  expect(none.last.stderr).toContain("ivin link needs the URL of a pull request or an issue")
  expect([...repo.session, ...none.session]).toEqual([])
}, 10_000)

test("a pull request relation outside created, referenced and reviewed says what is expected and exits 2", async () => {
  const env = { IVIN_SESSION_ID: "$SESSION" }
  const wrong = await link([[url, "--as", "resolved"]], env)
  const missing = await link([[url]], env)

  expect(wrong.last.code).toBe(2)
  expect(wrong.last.stderr).toContain(
    "--as must be created, referenced or reviewed for a pull request",
  )
  expect(missing.last.code).toBe(2)
  expect(missing.last.stderr).toContain("--as must be created, referenced or reviewed")
  expect([...wrong.session, ...missing.session]).toEqual([])
}, 10_000)

test("--json prints the stored annotation", async () => {
  const run = await link([[url, "--as", "created", "--json"]], { IVIN_SESSION_ID: "$SESSION" })

  expect(run.last.code).toBe(0)
  const output = JSON.parse(run.last.stdout) as { ok: boolean; annotation: Record<string, unknown> }
  expect(output).toMatchObject({
    ok: true,
    annotation: { id: run.session[0]!.id, kind: "pr", data: { url, relation: "created" } },
  })
}, 10_000)

const issue = "https://github.com/o/r/issues/4"

test("an issue URL stores an issue annotation, and linking it again updates it", async () => {
  const run = await link(
    [
      [`${issue}#issuecomment-1`, "--as", "referenced"],
      [issue, "--as", "resolved"],
    ],
    { IVIN_SESSION_ID: "$SESSION" },
  )

  expect(run.results.map((result) => result.code)).toEqual([0, 0])
  expect(run.session).toMatchObject([
    { ns: "cli", kind: "issue", data: { url: issue, relation: "resolved" } },
  ])
}, 10_000)

test("an issue takes resolved but not reviewed", async () => {
  const run = await link([[issue, "--as", "reviewed"]], { IVIN_SESSION_ID: "$SESSION" })

  expect(run.last.code).toBe(2)
  expect(run.last.stderr).toContain("--as must be created, referenced or resolved for an issue")
  expect(run.session).toEqual([])
}, 10_000)

test("--role is stored, deduced from --as when left out, and rejects other values with exit 2", async () => {
  const env = { IVIN_SESSION_ID: "$SESSION" }
  const related = await link([[issue, "--as", "referenced"]], env)
  const subject = await link([[issue, "--as", "referenced", "--role", "subject"]], env)
  const created = await link([[url, "--as", "created"]], env)
  const wrong = await link([[issue, "--as", "referenced", "--role", "main"]], env)

  expect(related.session).toMatchObject([{ data: { role: "related" } }])
  expect(subject.session).toMatchObject([{ data: { relation: "referenced", role: "subject" } }])
  expect(created.session).toMatchObject([{ data: { role: "subject" } }])
  expect(wrong.last.code).toBe(2)
  expect(wrong.last.stderr).toContain("--role must be subject or related")
  expect(wrong.session).toEqual([])
}, 20_000)
