import { Atom, type AtomRegistry } from "effect/reactivity"
import { type FileEdit, isUnsaved, noEdit } from "../rules/file-edit.ts"
import { fileKey } from "../rules/file-key.ts"

interface Edited extends FileEdit {
  readonly sessionId: string
  readonly workingFolder: string
  readonly path: string
}

const editsAtom = Atom.make<ReadonlyMap<string, Edited>>(new Map()).pipe(Atom.keepAlive)

const family = Atom.family((key: string) => {
  const [sessionId = "", workingFolder = "", path = ""] = key.split("\n")
  return Atom.writable(
    (get): FileEdit => get(editsAtom).get(key) ?? noEdit,
    (ctx, edit: FileEdit) => {
      const edits = new Map(ctx.get(editsAtom))
      if (edit === noEdit) edits.delete(key)
      else edits.set(key, { ...edit, sessionId, workingFolder, path })
      ctx.set(editsAtom, edits)
    },
  )
})

export const fileEditOf = (sessionId: string, workingFolder: string, path: string) =>
  family(fileKey(sessionId, workingFolder, path))

const unsavedFamily = Atom.family((sessionId: string) =>
  Atom.readable((get) =>
    [...get(editsAtom).values()]
      .filter((edit) => edit.sessionId === sessionId && isUnsaved(edit))
      .map((edit) => edit.path)
      .join("\n"),
  ),
)

// Through a string, so a keystroke in a file that was already unsaved notifies no one.
const unsavedPathsFamily = Atom.family((sessionId: string) =>
  Atom.readable((get): ReadonlyArray<string> => {
    const paths = get(unsavedFamily(sessionId))
    return paths === "" ? [] : paths.split("\n")
  }),
)

// The paths with unsaved edits in any folder the session browses.
export const unsavedPathsOf = (sessionId: string) => unsavedPathsFamily(sessionId)

// A clean entry only caches the file's text, which the next view reads again.
export const forgetCleanEdit = (
  registry: AtomRegistry.AtomRegistry,
  sessionId: string,
  workingFolder: string,
  path: string,
) => {
  const key = fileKey(sessionId, workingFolder, path)
  const edit = registry.get(editsAtom).get(key)
  if (edit === undefined || isUnsaved(edit) || edit.saving) return
  const edits = new Map(registry.get(editsAtom))
  edits.delete(key)
  registry.set(editsAtom, edits)
}

// Each entry holds the file's text, so one is kept only for an edit still to be saved.
export const dropSessionEditsAtom = Atom.fnSync(
  (
    { sessionId, keepUnsaved }: { readonly sessionId: string; readonly keepUnsaved: boolean },
    get,
  ) => {
    const edits = new Map(get.registry.get(editsAtom))
    for (const [key, edit] of edits)
      if (edit.sessionId === sessionId && !(keepUnsaved && (isUnsaved(edit) || edit.saving)))
        edits.delete(key)
    get.set(editsAtom, edits)
  },
)
