import { Atom } from "effect/reactivity"

export interface FolderToReveal {
  readonly sessionId: string
  readonly path: string
  readonly request: number
}

export const folderToRevealAtom = Atom.make<FolderToReveal | null>(null).pipe(Atom.keepAlive)
