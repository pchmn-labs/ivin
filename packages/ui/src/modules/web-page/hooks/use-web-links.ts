import { RegistryContext } from "@effect/atom-react"
import { useContext, useEffect } from "react"
import { isMac } from "../../keybinding/adapters/platform.ts"
import { onUnroutedWebLink, openInDefaultBrowser } from "../adapters/open-external.ts"
import { webPagesBridge } from "../adapters/web-pages.ts"
import { openPageWindowLink } from "../atoms/open-web-link.ts"
import { isWebLink, wantsOtherPlace } from "../rules/web-link.ts"
import { useOpenWebLink } from "./use-open-web-link.ts"

// Every web link clicked in the window follows the browser plugin's setting, whoever drew it.
export function useWebLinks() {
  const open = useOpenWebLink()
  const registry = useContext(RegistryContext)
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
    const pages = webPagesBridge()
    const stopPages = pages?.onNewWindow?.((key, url) => {
      if (!isWebLink(url)) return
      void openPageWindowLink(registry, url, () => pages.navigate(key, url), openInDefaultBrowser)
    })
    return () => {
      document.removeEventListener("click", onClick)
      document.removeEventListener("auxclick", onClick)
      stop()
      stopPages?.()
    }
  }, [open, registry])
}
