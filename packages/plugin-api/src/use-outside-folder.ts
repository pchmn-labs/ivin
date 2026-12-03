import { useEffect, useRef, useState } from "react"
import { type OutsideListing, useHost } from "./host-context.ts"

// One level of the folder `path` names, relative to the project folder, listed once each time
// `path` changes while it is not null; never kept up to date with the disk.
export function useOutsideFolder(sessionId: string, path: string | null) {
  const listOutsideFolder = useHost().useListOutsideFolder()
  const [listing, setListing] = useState<{ path: string; value: OutsideListing } | null>(null)
  const asked = useRef(0)
  const load = (folder: string) => {
    const call = ++asked.current
    void listOutsideFolder(sessionId, folder).then((value) => {
      if (call === asked.current) setListing({ path: folder, value })
    })
  }
  useEffect(() => {
    if (path === null) {
      asked.current++
      setListing(null)
    } else load(path)
  }, [sessionId, path])
  return {
    // Null while the folder `path` names loads.
    listing: listing !== null && listing.path === path ? listing.value : null,
    retry: () => {
      if (path !== null) {
        setListing(null)
        load(path)
      }
    },
  }
}
