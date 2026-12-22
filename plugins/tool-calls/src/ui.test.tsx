import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { activatePlugin, testUiHost } from "@ivin/ui/plugin-testing"
import { UiHostProvider } from "@ivin/plugin-api/ui"
import type { TaskItem, ToolCallItem, UiHost } from "@ivin/plugin-api/ui"
import { fileChangeHunksOf, fileChangeOf } from "./rules/file-changes.ts"
import { activate } from "./ui.tsx"

const mount = async (item: ToolCallItem, overrides: Partial<UiHost> = {}) => {
  const ToolCall = activatePlugin(activate, "tool-calls")("transcript.toolCall")
  const host: UiHost = {
    ...testUiHost,
    ...overrides,
    components: {
      ...testUiHost.components,
      FilePath: ({ path }: { path: string }) => <a href={path}>{path}</a>,
      ChangeChip: ({ path, added, removed }) => <span>{`chip ${path} +${added} -${removed}`}</span>,
      DiffText: ({ hunks }) => <pre>{`diff of ${hunks.length} hunk`}</pre>,
      ChangedFiles: ({ files, onOpen }) => (
        <button type="button" onClick={() => onOpen(files[0]!.path)}>
          {`changed ${files.length}`}
        </button>
      ),
      TaskRun: ({ taskId, preview }) => <p>{`run ${taskId}${preview ? " preview" : ""}`}</p>,
    },
  }
  await render(
    <UiHostProvider host={host}>
      <ToolCall item={item} sessionId="s1" />
    </UiHostProvider>,
  )
}

const tool = (status: ToolCallItem["status"], output: string | null): ToolCallItem => ({
  id: "i0",
  sessionId: "s1",
  position: 0,
  at: 0,
  type: "tool_call",
  toolCallId: "t0",
  name: "Read",
  kind: "read",
  input: { file_path: "/a.ts" },
  status,
  output,
})

test("a tool call's result stays folded under its row until the row is clicked", async () => {
  await mount(tool("done", "file contents"))
  await expect.element(page.getByText("file contents")).not.toBeInTheDocument()
  await page.getByText("Read").click()
  await expect.element(page.getByText("file contents")).toBeVisible()
})

test("a failed tool call says so, a finished one shows nothing", async () => {
  await mount({ ...tool("error", "boom"), id: "i1" })
  await expect.element(page.getByText("failed")).toBeVisible()
  await mount({ ...tool("done", "out"), id: "i2", name: "Bash", input: { command: "ls" } })
  await expect.element(page.getByText("ls")).toBeVisible()
  expect(
    page.getByText("ls").element().closest("summary")?.querySelector('[data-testid="tool-status"]'),
  ).toBeNull()
})

test("a tool without a main argument shows its full input in the folded details", async () => {
  await mount({ ...tool("done", "out"), name: "Custom", input: { a: 1 } })
  await page.getByText("Custom").click()
  await expect.element(page.getByText(/"a": 1/)).toBeVisible()
})

test("a skill call names its skill on a row that does not open, unless it failed", async () => {
  const skill = {
    ...tool("done", "Launching skill: implement"),
    name: "Skill",
    kind: "skill" as const,
  }
  await mount({ ...skill, input: { skill: "implement", args: "#122" } })
  await expect.element(page.getByText("/implement #122")).toBeVisible()
  expect(page.getByText("/implement #122").element().closest("details")).toBeNull()
  await mount({
    ...skill,
    id: "i1",
    status: "error",
    output: "Unknown skill",
    input: { skill: "nope" },
  })
  await page.getByText("/nope").click()
  await expect.element(page.getByText("Unknown skill")).toBeVisible()
})

test("the file a tool reads or writes is a link to it on the row", async () => {
  await mount(tool("done", "file contents"))
  await expect.element(page.getByRole("link", { name: "/a.ts" })).toBeVisible()
  await mount({ ...tool("done", "out"), id: "i1", name: "Bash", input: { command: "ls" } })
  await expect.element(page.getByRole("link", { name: "ls" })).not.toBeInTheDocument()
})

test("a subagent the turn waited for shows its run under its row, and Details opens the whole run", async () => {
  const opened: unknown[] = []
  const run: TaskItem = {
    id: "i3",
    sessionId: "s1",
    position: 0,
    at: 0,
    type: "task",
    taskId: "t0",
    toolCallId: "t0",
    kind: "agent",
    description: "Review the branch",
    status: "completed",
    summary: null,
    output: null,
  }
  await mount(
    {
      ...tool("done", ""),
      id: "i3",
      name: "Agent",
      kind: "agent",
      input: { description: "Review the branch", prompt: "Review it" },
    },
    {
      useTask: () => run,
      useOpenView: () => async (_sessionId, view, params) => void opened.push({ view, params }),
    },
  )
  await page.getByTestId("agent-details").click()
  await expect.element(page.getByText("run t0 preview")).not.toBeInTheDocument()
  expect(opened).toEqual([
    {
      view: "tool-calls/task",
      params: { taskId: "t0", kind: "agent", description: "Review the branch" },
    },
  ])
  await page.getByText("Review the branch").click()
  await expect.element(page.getByText("run t0 preview")).toBeVisible()
})

const edit = (status: ToolCallItem["status"]): ToolCallItem => ({
  ...tool(status, "updated"),
  name: "Edit",
  kind: "edit",
  input: { file_path: "/w/a.ts", old_string: "a", new_string: "b\nc" },
})

test("a successful Edit shows its path as a chip with its line counts, and its diff once opened", async () => {
  await mount(edit("done"))
  await expect.element(page.getByText("chip /w/a.ts +2 -1")).toBeVisible()
  await page.getByText("Edit").click()
  await expect.element(page.getByText("diff of 1 hunk")).toBeVisible()
})

test("a failed Edit keeps the plain path, with no counts and no diff", async () => {
  await mount(edit("error"))
  await expect.element(page.getByText("/w/a.ts")).toBeVisible()
  await expect.element(page.getByText(/chip/)).not.toBeInTheDocument()
  await page.getByText("Edit").click()
  await expect.element(page.getByText(/diff of/)).not.toBeInTheDocument()
})

const mountTurnEnd = async (
  calls: ToolCallItem[],
  openDiff: UiHost["useOpenDiff"],
  openView: UiHost["useOpenView"] = testUiHost.useOpenView,
) => {
  const TurnEnd = activatePlugin(activate, "tool-calls")("transcript.turnEnd")
  const host: UiHost = {
    ...testUiHost,
    useSession: () => ({ workingFolder: "/w" }) as never,
    useOpenDiff: openDiff,
    useOpenView: openView,
    components: {
      ...testUiHost.components,
      ChangedFiles: ({ files, onOpen }) => (
        <button type="button" onClick={() => onOpen(files[0]!.path)}>
          {`changed ${files.length}`}
        </button>
      ),
    },
  }
  await render(
    <UiHostProvider host={host}>
      <TurnEnd sessionId="s1" turnId="u1" isLast calls={calls} />
    </UiHostProvider>,
  )
}

test("a running Bash command keeps its whole text", async () => {
  const command = `echo ${"x".repeat(5000)} && echo end`
  await mount({
    ...tool("running", null),
    id: "b-running",
    name: "Bash",
    kind: "command",
    input: { command },
  })
  expect(document.body.textContent).toContain(command)
})

test("a shortened completed Bash command reads whole when its row opens", async () => {
  const command = `echo ${"y".repeat(5000)} && echo end`
  const full = {
    ...tool("done", "out"),
    id: "b-big",
    name: "Bash",
    kind: "command" as const,
    input: { command },
  }
  let reads = 0
  await mount(
    {
      ...full,
      input: { command: command.slice(0, 4096) },
      inputSizes: [{ path: "command", size: command.length }],
    },
    {
      useReadToolCall: () => async () => {
        reads++
        return { item: full }
      },
    },
  )
  expect(reads).toBe(0)
  expect(document.body.textContent).not.toContain("echo end")
  await page.getByText("Bash").click()
  await expect.poll(() => reads).toBe(1)
  await expect.poll(() => document.body.textContent).toContain(command)
})

test("the turn's changed files open their diff by path from the working folder", async () => {
  const opened: string[] = []
  await mountTurnEnd([edit("done"), edit("done"), tool("done", "x")], () => async (_, path) => {
    opened.push(path)
    return undefined
  })
  await page.getByText("changed 1").click()
  expect(opened).toEqual(["a.ts"])
})

test("a changed file outside the working folder opens the call's own diff, not git's", async () => {
  const diffs: string[] = []
  const views: { view: string; params: unknown }[] = []
  const outside: ToolCallItem = {
    ...edit("done"),
    input: { file_path: "/other/b.ts", old_string: "a", new_string: "b" },
  }
  await mountTurnEnd(
    [outside],
    () => async (_, path) => void diffs.push(path),
    () => async (_, view, params) => void views.push({ view, params }),
  )
  await page.getByText("changed 1").click()
  expect(diffs).toEqual([])
  expect(views).toEqual([
    {
      view: "tool-calls/outside-diff",
      params: { path: "/other/b.ts", itemIds: [outside.id] },
    },
  ])
})

test("a turn that changed no file shows no card", async () => {
  await mountTurnEnd([tool("done", "x"), edit("error")], () => async () => undefined)
  await expect.element(page.getByText(/changed/)).not.toBeInTheDocument()
})

const shortened = (item: ToolCallItem, overrides: Partial<ToolCallItem> = {}): ToolCallItem => {
  const output = item.output ?? ""
  return {
    ...item,
    output: output.slice(0, 12),
    outputSize: output.length,
    ...overrides,
  }
}

test("a shortened tool call loads its whole output only when its row opens, and Copy copies it", async () => {
  const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue()
  const fullOutput = `start\n${"x".repeat(20_000)}\nend`
  const full = { ...tool("done", fullOutput), id: "big" }
  let reads = 0
  await mount(shortened(full), {
    useReadToolCall: () => async () => {
      reads++
      return { item: full }
    },
  })
  expect(reads).toBe(0)
  expect(document.body.textContent).not.toContain("end")
  await page.getByText("Read").click()
  await expect.poll(() => reads).toBe(1)
  await expect
    .poll(() => document.querySelector(".iv-code-block__text")?.textContent)
    .toBe(fullOutput)
  await page.elementLocator(document.querySelector(".iv-code-block")!).hover()
  await page.getByRole("button", { name: "Copy" }).click()
  expect(writeText).toHaveBeenCalledWith(fullOutput)
})

test("a shortened Edit and Write show the same counts closed as their opened diffs", async () => {
  const editFull: ToolCallItem = {
    ...edit("done"),
    id: "e-big",
    input: {
      file_path: "/w/a.ts",
      old_string: Array.from({ length: 50 }, (_, i) => `line ${i}`).join("\n"),
      new_string: Array.from({ length: 50 }, (_, i) => (i === 20 ? "changed" : `line ${i}`)).join(
        "\n",
      ),
    },
  }
  const editSummary = fileChangeOf(editFull)!
  const editHunks = fileChangeHunksOf(editFull)!
  expect(editSummary).toMatchObject({
    added: editHunks.flat().filter((line) => line.kind === "added").length,
    removed: editHunks.flat().filter((line) => line.kind === "removed").length,
  })
  const editShort = shortened(editFull, {
    input: {
      file_path: "/w/a.ts",
      old_string: "line 0\nline 1",
      new_string: "line 0\nline 1",
    },
    inputSizes: [
      { path: "old_string", size: 500 },
      { path: "new_string", size: 500 },
    ],
    fileChange: editSummary,
  })
  await mount(editShort, {
    useReadToolCall: () => async () => ({ item: editFull }),
  })
  await expect.element(page.getByText("chip /w/a.ts +1 -1")).toBeVisible()
  expect(document.body.textContent).not.toContain("diff of")
  await page.getByText("Edit").click()
  await expect.element(page.getByText("diff of 1 hunk")).toBeVisible()

  const writeFull: ToolCallItem = {
    ...tool("done", "File created successfully at: /w/b.ts"),
    id: "w-big",
    name: "Write",
    kind: "edit",
    input: { file_path: "/w/b.ts", content: "a\nb\nc\n" },
  }
  const writeSummary = fileChangeOf(writeFull)!
  const writeHunks = fileChangeHunksOf(writeFull)!
  expect(writeSummary).toMatchObject({
    added: writeHunks.flat().filter((line) => line.kind === "added").length,
    removed: writeHunks.flat().filter((line) => line.kind === "removed").length,
  })
  await mount(
    shortened(writeFull, {
      input: { file_path: "/w/b.ts", content: "a\nb" },
      inputSizes: [{ path: "content", size: 6 }],
      fileChange: writeSummary,
    }),
    { useReadToolCall: () => async () => ({ item: writeFull }) },
  )
  await expect.element(page.getByText("chip /w/b.ts +3 -0")).toBeVisible()
})
