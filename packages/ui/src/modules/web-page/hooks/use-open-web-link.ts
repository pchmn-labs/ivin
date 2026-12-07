import { RegistryContext } from "@effect/atom-react"
import { useCallback, useContext } from "react"
import { openInDefaultBrowser } from "../adapters/open-external.ts"
import { openWebLink, type WebLink } from "../atoms/open-web-link.ts"

export function useOpenWebLink() {
  const registry = useContext(RegistryContext)
  return useCallback(
    (link: WebLink) => void openWebLink(registry, link, openInDefaultBrowser),
    [registry],
  )
}
