import type { FileList } from "@ivin/contracts/file"

const MAX_REMEMBERED = 64

export const listKey = (sessionId: string, folder?: string) => `${sessionId}\n${folder ?? ""}`

// Each session's last file list, kept while every folder it was listed from keeps its feed open.
export const rememberedLists = () => {
  const lists = new Map<
    string,
    { readonly generation: string; readonly roots: ReadonlyArray<string>; readonly list: FileList }
  >()
  return {
    get: (key: string, generation: string) => {
      const hit = lists.get(key)
      return hit?.generation === generation ? hit.list : undefined
    },
    set: (key: string, generation: string, roots: ReadonlyArray<string>, list: FileList) => {
      lists.delete(key)
      lists.set(key, { generation, roots, list })
      if (lists.size > MAX_REMEMBERED) lists.delete(lists.keys().next().value!)
    },
    closed: (root: string) => {
      for (const [key, { roots }] of lists) if (roots.includes(root)) lists.delete(key)
    },
    forgetSession: (sessionId: string) => {
      for (const key of lists.keys()) if (key.startsWith(listKey(sessionId))) lists.delete(key)
    },
    has: (key: string) => lists.has(key),
  }
}
