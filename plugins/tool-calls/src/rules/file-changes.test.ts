import { describe, expect, it } from "vitest"
import { fileChangeOf, turnChanges } from "./file-changes.ts"

const call = (
  name: string,
  input: unknown,
  output: string | null = "ok",
  status = "done" as const,
) => ({
  name,
  input,
  output,
  status,
})

describe("fileChangeOf", () => {
  it("counts the lines an Edit removes and adds, keeping three lines of context", () => {
    const before = ["a", "b", "c", "d", "e", "f", "g"].join("\n")
    const after = ["a", "b", "c", "X", "e", "f", "g"].join("\n")
    const change = fileChangeOf(
      call("Edit", { file_path: "/x/a.ts", old_string: before, new_string: after }),
    )
    expect(change).toMatchObject({ path: "/x/a.ts", added: 1, removed: 1 })
    expect(change!.hunks[0]!.map((l) => `${l.kind}:${l.text}`)).toEqual([
      "context:a",
      "context:b",
      "context:c",
      "removed:d",
      "added:X",
      "context:e",
      "context:f",
      "context:g",
    ])
  })

  it("drops context beyond three lines of the changed ones", () => {
    const lines = Array.from({ length: 20 }, (_, i) => `l${i}`)
    const changed = lines.with(10, "changed")
    const [hunk] = fileChangeOf(
      call("Edit", {
        file_path: "a",
        old_string: lines.join("\n"),
        new_string: changed.join("\n"),
      }),
    )!.hunks
    expect(hunk).toHaveLength(8)
  })

  it("treats an empty old_string as all added, and an empty content as nothing", () => {
    expect(
      fileChangeOf(call("Edit", { file_path: "a", old_string: "", new_string: "x\ny" })),
    ).toMatchObject({
      added: 2,
      removed: 0,
    })
    expect(fileChangeOf(call("Write", { file_path: "a", content: "" }))).toMatchObject({
      added: 0,
      removed: 0,
    })
  })

  it("does not count a trailing newline as a line", () => {
    expect(fileChangeOf(call("Write", { file_path: "a", content: "x\ny\n" }))!.added).toBe(2)
  })

  it("makes one hunk per MultiEdit edit", () => {
    const change = fileChangeOf(
      call("MultiEdit", {
        file_path: "a",
        edits: [
          { old_string: "a", new_string: "b" },
          { old_string: "c", new_string: "d\ne" },
        ],
      }),
    )!
    expect(change.hunks).toHaveLength(2)
    expect([change.added, change.removed]).toEqual([3, 2])
  })

  it("knows a Write created the file only when the output says so", () => {
    const write = (output: string | null) =>
      fileChangeOf(call("Write", { file_path: "a", content: "x" }, output))!
    expect(write("File created successfully at: a").created).toBe(true)
    expect(write("The file a has been updated.").created).toBe(false)
    expect(write(null).created).toBeNull()
  })

  it("is null for a failed call, another tool or an input it cannot read", () => {
    expect(
      fileChangeOf(
        call("Edit", { file_path: "a", old_string: "x", new_string: "y" }, "no", "error" as never),
      ),
    ).toBeNull()
    expect(fileChangeOf(call("Read", { file_path: "a" }))).toBeNull()
    expect(fileChangeOf(call("Edit", { file_path: "a" }))).toBeNull()
    expect(fileChangeOf(call("Edit", "text"))).toBeNull()
  })

  it("diffs a 500-line string without falling back to the whole text", () => {
    const before = Array.from({ length: 500 }, (_, i) => `line ${i}`)
    const after = before.with(250, "new")
    const change = fileChangeOf(
      call("Edit", { file_path: "a", old_string: before.join("\n"), new_string: after.join("\n") }),
    )!
    expect([change.added, change.removed]).toEqual([1, 1])
  })

  it("keeps non-ASCII text as it is", () => {
    const change = fileChangeOf(
      call("Edit", { file_path: "é.ts", old_string: "héllo 👋", new_string: "日本語" }),
    )!
    expect(change.hunks[0]!.map((l) => l.text)).toEqual(["héllo 👋", "日本語"])
  })
})

describe("turnChanges", () => {
  it("sums the counts of a file changed by several calls, in the order the file first changed", () => {
    const changes = turnChanges([
      call("Edit", { file_path: "b", old_string: "1", new_string: "2" }),
      call("Write", { file_path: "a", content: "x\ny" }),
      call("Edit", { file_path: "b", old_string: "3", new_string: "4\n5" }),
      call("Bash", { command: "sed" }),
    ])
    expect(changes.map((c) => [c.path, c.added, c.removed, c.hunks.length])).toEqual([
      ["b", 3, 2, 2],
      ["a", 2, 0, 1],
    ])
  })

  it("leaves out the calls that failed", () => {
    expect(
      turnChanges([call("Write", { file_path: "a", content: "x" }, "no", "error" as never)]),
    ).toEqual([])
  })
})
