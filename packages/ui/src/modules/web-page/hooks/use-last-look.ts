import { useEffect, useState } from "react"
import { webPagesBridge } from "../adapters/web-pages.ts"

// While a page wakes, the desktop app answers a capture with the page as it was when it went to sleep.
export function useLastLook(key: string, waking: boolean): string | null {
  const [look, setLook] = useState<string | null>(null)
  useEffect(() => {
    if (!waking) return setLook(null)
    let current = true
    void webPagesBridge()
      ?.capture(key)
      .then((image) => current && setLook(image))
    return () => {
      current = false
    }
  }, [key, waking])
  return look
}
