import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, test, vi } from "vitest"
import type { TaskNotice } from "../../acp/rules/task-extension.ts"
import transcript from "../rules/fixtures/subagent-transcript.jsonl?raw"
import { watchSubagents } from "./subagent-files.ts"

const PARENT = "ce3c36cc-ca4d-4146-9016-b6f75b7296dc"
const SUBAGENT = "1fb9bca2-d695-4cbe-af49-d0d8c313ea70"
const lines = transcript.split("\n").filter((line) => line !== "")
const stops: Array<() => void> = []
const folders: string[] = []

afterEach(async () => {
  for (const stop of stops.splice(0)) stop()
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true })
})

const brainWith = async (listed: readonly string[]) => {
  const brain = await mkdtemp(join(tmpdir(), "ivin-agy-brain-"))
  folders.push(brain)
  await mkdir(join(brain, PARENT, ".system_generated", "subagents"), { recursive: true })
  for (const id of listed) await listSubagent(brain, id)
  return brain
}

const listSubagent = async (brain: string, id: string) => {
  const own = join(brain, id, ".system_generated")
  await mkdir(join(own, "messages"), { recursive: true })
  await mkdir(join(own, "logs"), { recursive: true })
  await writeFile(
    join(own, "messages", "first.json"),
    JSON.stringify({
      content: "Run sleep 4 three times.",
      sourceMetadata: { tool: { toolCall: { id: `call-${id}`, name: "invoke_subagent" } } },
    }),
  )
  await writeFile(
    join(brain, PARENT, ".system_generated", "subagents", `${id}.json`),
    JSON.stringify({ subagentDescriptor: { role: "Sleeper" }, state: "SUBAGENT_STATE_ALIVE" }),
  )
}

const watch = (brain: string, takes: (notice: TaskNotice) => boolean = () => true) => {
  const notices: TaskNotice[] = []
  const notify = (notice: TaskNotice) => {
    const took = takes(notice)
    if (took) notices.push(notice)
    return took
  }
  stops.push(watchSubagents(PARENT, notify, { brain, pollMs: 10 }))
  return notices
}

const sendToParent = (brain: string, content: string) =>
  mkdir(join(brain, PARENT, ".system_generated", "messages"), { recursive: true }).then(() =>
    writeFile(
      join(brain, PARENT, ".system_generated", "messages", "result.json"),
      JSON.stringify({ sender: SUBAGENT, timestamp: "2026-12-20T22:42:22Z", content }),
    ),
  )

test("a subagent listed after the watch starts is followed from its call to its last step", async () => {
  const brain = await brainWith([])
  const notices = watch(brain)
  await new Promise((resolve) => setTimeout(resolve, 30))
  await listSubagent(brain, SUBAGENT)
  const file = join(brain, SUBAGENT, ".system_generated", "logs", "transcript_full.jsonl")
  await appendFile(file, `${lines.slice(0, 3).join("\n")}\n${lines[3]!.slice(0, 20)}`)

  await vi.waitFor(() =>
    expect(notices[0]).toEqual({
      type: "started",
      session: SUBAGENT,
      toolCallId: `call-${SUBAGENT}`,
      description: "Sleeper",
      prompt: "Run sleep 4 three times.",
    }),
  )
  await sendToParent(brain, "The whole result, which the transcript cuts.")
  await appendFile(file, `${lines[3]!.slice(20)}\n${lines.slice(4).join("\n")}\n`)

  await vi.waitFor(() =>
    expect(notices.at(-1)).toMatchObject({
      type: "ended",
      outcome: "completed",
      summary: "The whole result, which the transcript cuts.",
    }),
  )
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(notices.filter((n) => n.type === "ended")).toHaveLength(1)
  expect(notices.filter((n) => n.type === "started")).toHaveLength(1)
})

test("a subagent already listed when the watch starts belongs to an earlier run", async () => {
  const brain = await brainWith([SUBAGENT])
  const notices = watch(brain)
  await new Promise((resolve) => setTimeout(resolve, 60))

  expect(notices).toEqual([])
})

test("a start the run did not take yet is sent again", async () => {
  const brain = await brainWith([])
  let refusals = 2
  const notices = watch(brain, (notice) => notice.type !== "started" || refusals-- <= 0)
  await new Promise((resolve) => setTimeout(resolve, 30))
  await listSubagent(brain, SUBAGENT)

  await vi.waitFor(() => expect(notices.map((n) => n.type)).toEqual(["started"]))
})
