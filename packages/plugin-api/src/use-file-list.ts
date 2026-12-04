import { useEffect, useRef, useState } from "react"
import { type FileListing, useHost } from "./host-context.ts"
import { keepListing } from "./keep-listing.ts"

// The files of `folder` (the working folder when absent), listed again after each change on disk while `active`.
export function useFileList(sessionId: string, active: boolean, folder?: string) {
  const host = useHost()
  const listFiles = host.useListFiles()
  const [listing, setListing] = useState<FileListing | null>(null)
  const asked = useRef(0)
  const shown = useRef(0)
  const load = () => {
    const call = ++asked.current
    void listFiles(sessionId, folder).then((next) => {
      // A listing asked before the one shown is older, however late it arrives.
      if (call < shown.current) return
      shown.current = call
      setListing((current) => keepListing(current, next))
    })
  }
  useEffect(() => {
    if (active) load()
    else {
      shown.current = ++asked.current
      setListing(null)
    }
  }, [active, folder])
  host.useFolderChanges(
    sessionId,
    (paths) => {
      if (active && paths.length > 0) load()
    },
    folder,
  )
  return { listing, retry: load }
}
