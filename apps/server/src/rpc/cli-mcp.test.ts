import { AnnotationRpcs } from "@ivin/contracts/annotation"
import { SessionRpcs } from "@ivin/contracts/session"
import { layerHarnesses, layerScripted } from "@ivin/harness"
import { Layer } from "effect"
import { spawn } from "node:child_process"
import { readFileSync } from "node:fs"
import { createInterface } from "node:readline"
import { expect, inject, test } from "vitest"
import { listAnnotations } from "../modules/annotation/usecases/list-annotations.ts"
import { createSession } from "../modules/session/usecases/create-session.ts"
import { listSessions } from "../modules/session/usecases/list-sessions.ts"
import { renameSession } from "../modules/session/usecases/rename-session.ts"
import { cliServerFor } from "./cli-server.ts"
import { annotationHandlers } from "./handlers/annotation.ts"
import { layerSessionServices, sessionHandlers } from "./handlers/session.ts"

const { withCliServer } = cliServerFor(
  SessionRpcs.merge(AnnotationRpcs),
  Layer.mergeAll(sessionHandlers, annotationHandlers),
  layerSessionServices.pipe(Layer.provideMerge(layerHarnesses([layerScripted([])]))),
)

// Sends each request to one `ivin mcp`, in order, and returns each answer's result.
const askMcp = (env: Record<string, string>, requests: readonly object[]) =>
  new Promise<unknown[]>((resolve, reject) => {
    const child = spawn(process.execPath, [inject("cliPath"), "mcp"], {
      env: { ...process.env, ...env },
    })
    const answers: unknown[] = []
    const lines = createInterface({ input: child.stdout })
    const next = () => {
      const request = requests[answers.length]
      if (request === undefined) return child.stdin.end()
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: answers.length, ...request })}\n`)
    }
    lines.on("line", (line) => {
      answers.push((JSON.parse(line) as { result: unknown }).result)
      next()
    })
    child.on("close", () => resolve(answers))
    child.on("error", reject)
    next()
  })

const call = (name: string, args: object) => ({
  method: "tools/call",
  params: { name, arguments: args },
})

test("ivin mcp lists link and rename_session with no plugin, and runs them on its session", async () => {
  const outcome = await withCliServer(async (socketPath, run) => {
    const session = await run(createSession("/p"))
    const answers = await askMcp({ IVIN_SOCKET: socketPath, IVIN_SESSION_ID: session.id }, [
      { method: "tools/list" },
      call("link", { url: "https://github.com/o/r/pull/1", as: "created" }),
      call("rename_session", { title: "  Fix tab drag  " }),
    ])
    return {
      answers,
      annotations: await run(listAnnotations({ _tag: "session", sessionId: session.id }, null)),
      title: (await run(listSessions("/p")))[0]!.title,
    }
  })
  const [list, linked, renamed] = outcome.answers as [{ tools: { name: string }[] }, object, object]
  expect(list.tools.map(({ name }) => name)).toEqual([
    "link",
    "rename_session",
    "list_sessions",
    "read_session",
    "send_to_session",
    "list_harnesses",
    "create_session",
    "show_visual",
  ])
  expect(linked).not.toHaveProperty("isError")
  expect(outcome.annotations).toMatchObject([
    {
      ns: "cli",
      kind: "pr",
      data: { url: "https://github.com/o/r/pull/1", relation: "created", role: "subject" },
    },
  ])
  expect(renamed).not.toHaveProperty("isError")
  expect(outcome.title).toBe("Fix tab drag")
}, 15_000)

test("the built-in tools fail with the messages of ivin link and ivin session rename", async () => {
  const outcome = await withCliServer(async (socketPath, run) => {
    const session = await run(createSession("/p"))
    await run(renameSession(session.id, "Mine"))
    const answers = await askMcp({ IVIN_SOCKET: socketPath, IVIN_SESSION_ID: session.id }, [
      call("link", { url: "https://github.com/o/r/issues/1", as: "reviewed" }),
      call("rename_session", { title: "Fix tab drag" }),
    ])
    return { answers, title: (await run(listSessions("/p")))[0]!.title }
  })
  expect(outcome.answers).toEqual([
    {
      content: [
        { type: "text", text: "--as must be created, referenced or resolved for an issue." },
      ],
      isError: true,
    },
    {
      content: [
        { type: "text", text: "The user named this session, so its title stays as it is." },
      ],
      isError: true,
    },
  ])
  expect(outcome.title).toBe("Mine")
}, 15_000)

test("show_visual names the wrong field, and writes an export outside the transcript", async () => {
  const cards = [
    { id: "a", title: "Queue", icon: "table" },
    { id: "b", title: "Worker", main: true },
  ]
  const answers = await withCliServer(async (socketPath, run) => {
    const session = await run(createSession("/p"))
    return askMcp({ IVIN_SOCKET: socketPath, IVIN_SESSION_ID: session.id }, [
      call("show_visual", { title: "Jobs", cards, links: [{ from: "a", to: "z" }] }),
      call("show_visual", { title: "Jobs / été", cards, export: true }),
    ])
  })
  const [refused, exported] = answers as { content: { text: string }[]; isError?: boolean }[]
  expect(refused).toMatchObject({ isError: true })
  expect(refused!.content[0]!.text).toContain("links[0].to")
  const file = /\S+jobs-ete\.html/.exec(exported!.content[0]!.text)?.[0]
  expect(readFileSync(file!, "utf8")).toContain("Worker")
}, 15_000)
