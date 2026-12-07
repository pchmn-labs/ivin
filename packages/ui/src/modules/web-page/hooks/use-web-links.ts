import { useEffect } from "react"
import { isMac } from "../../keybinding/adapters/platform.ts"
import { onUnroutedWebLink } from "../adapters/open-external.ts"
import { isWebLink, wantsOtherPlace } from "../rules/web-link.ts"
import { useOpenWebLink } from "./use-open-web-link.ts"

// Every web link clicked in the window follows the browser plugin's setting, whoever drew it.
export function useWebLinks() {
  const open = useOpenWebLink()
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return
      if (event.type === "click" ? event.button !== 0 : event.button !== 1) return
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null
      // The written address, since a relative one resolves against the window's own page.
      const url = anchor?.getAttribute("href")
      if (anchor == null || !isWebLink(url)) return
      event.preventDefault()
      const card = anchor.closest("[data-link-session]")
      open({
        url,
        sessionId: card?.getAttribute("data-link-session") ?? null,
        otherPlace: wantsOtherPlace(event, isMac()),
      })
    }
    document.addEventListener("click", onClick)
    document.addEventListener("auxclick", onClick)
    const stop = onUnroutedWebLink(({ url, otherPlace }) => {
      if (isWebLink(url)) open({ url, sessionId: null, otherPlace })
    })
    return () => {
      document.removeEventListener("click", onClick)
      document.removeEventListener("auxclick", onClick)
      stop()
    }
  }, [open])
}
