import { type Atom, AsyncResult } from "effect/reactivity"
import { expect, test, vi } from "vitest"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeFileSlice } from "../../../core/fake-server/file.ts"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { askAboutFiles, checkedFilesOf } from "./checked-files.ts"
import { diffOf } from "./read-diff.ts"
import { fileContentOf } from "./read-file.ts"

const project = "/project"

const setup = () => {
  const sessions = new Map([
    ["s1", makeTestSession({ id: "s1", projectPath: project, title: "s1" })],
  ])
  return makeTestRegistry(composeFakeServer(fakeFileSlice({ sessions })))
}

const valueOf = (result: unknown) => (AsyncResult.isSuccess(result as never) ? result : null)

test("diffs, files and path checks of one working folder share one file.watch", async () => {
  const { registry, server } = setup()
  server.files.set(`${project}/a.ts`, { kind: "text", text: "a1" })
  server.files.set(`${project}/b.ts`, { kind: "text", text: "b1" })
  const atoms: ReadonlyArray<Atom.Atom<unknown>> = [
    diffOf("diff", "s1", project, "a.ts"),
    diffOf("diff", "s1", project, "b.ts"),
    fileContentOf("s1", project, "a.ts"),
    fileContentOf("s1", project, "b.ts"),
    checkedFilesOf("s1", project),
  ]
  askAboutFiles(registry, "s1", project, ["a.ts"])
  for (const atom of atoms) registry.mount(atom)
  await vi.waitFor(() => {
    for (const atom of atoms) expect(valueOf(registry.get(atom))).not.toBeNull()
  })
  expect(server.callsOf("file.watch")).toBe(1)

  server.files.set(`${project}/b.ts`, { kind: "text", text: "b2" })
  server.changeOnDisk(project, ["b.ts"])
  await vi.waitFor(() =>
    expect(registry.get(fileContentOf("s1", project, "b.ts"))).toMatchObject({
      value: { text: "b2" },
    }),
  )
  expect(registry.get(fileContentOf("s1", project, "a.ts"))).toMatchObject({
    value: { text: "a1" },
  })
})

test("a path seen in a transcript after the watch opened does not reopen it", async () => {
  const { registry, server } = setup()
  server.files.set(`${project}/a.ts`, { kind: "text", text: "" })
  server.folders.set(project, [{ name: "a.ts", kind: "file" } as never])
  registry.mount(checkedFilesOf("s1", project))
  askAboutFiles(registry, "s1", project, ["a.ts"])
  await vi.waitFor(() =>
    expect(registry.get(checkedFilesOf("s1", project))).toMatchObject({
      value: { existing: new Set(["a.ts"]) },
    }),
  )
  askAboutFiles(registry, "s1", project, ["b.ts"])
  await vi.waitFor(() =>
    expect(registry.get(checkedFilesOf("s1", project))).toMatchObject({
      value: { asked: new Set(["a.ts", "b.ts"]) },
    }),
  )
  expect(server.callsOf("file.watch")).toBe(1)
})
