import type { WebPageProps } from "@ivin/plugin-api/ui"
import { useEffect, useImperativeHandle, useRef, useState } from "react"
import { EmptyMessage } from "../../../core/components/empty-message/empty-message.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { openInDefaultBrowser } from "../adapters/open-external.ts"
import { holdWebPage, webPagesBridge } from "../adapters/web-pages.ts"
import { useWebPageFrame } from "../hooks/use-web-page-frame.ts"
import { useWebPageState } from "../hooks/use-web-page-state.ts"
import { pageFailureMessage } from "../rules/page-failure.ts"
import { isWebLink } from "../rules/web-link.ts"
import { WebPageBar } from "./web-page-bar.tsx"
import "./web-page.css"

export function WebPage({ url, pageKey, bar, onStateChange, ref }: WebPageProps) {
  const [ownKey] = useState(() => `page:${crypto.randomUUID()}`)
  const key = pageKey ?? ownKey
  const bridge = webPagesBridge()
  const element = useRef<HTMLDivElement>(null)
  const state = useWebPageState(key)
  const failure = state?.failure ?? null

  useEffect(() => holdWebPage(key, pageKey !== undefined), [key, pageKey])
  const loaded = useRef<{ key: string; url: string } | null>(null)
  useEffect(() => {
    const last = loaded.current
    if (bridge === null || (last?.key === key && last.url === url)) return
    // The first address creates the page, or finds the kept one as it was; a later one loads.
    if (last?.key !== key) bridge.open(key, url)
    else if (isWebLink(url)) bridge.navigate(key, url)
    loaded.current = { key, url }
  }, [bridge, key, url])
  // After the open above: the desktop app drops the bounds of a page it has not created yet.
  const { image } = useWebPageFrame(key, element, bridge !== null && failure === null)

  useImperativeHandle(
    ref,
    () => ({
      navigate: (address) => isWebLink(address) && bridge?.navigate(key, address),
      back: () => bridge?.act(key, "back"),
      forward: () => bridge?.act(key, "forward"),
      reload: () => bridge?.act(key, "reload"),
      stop: () => bridge?.act(key, "stop"),
      focus: () => bridge?.act(key, "focus"),
    }),
    [bridge, key],
  )

  const reportState = useRef(onStateChange)
  useEffect(() => {
    reportState.current = onStateChange
  })
  useEffect(() => {
    if (state === undefined) return
    const { failure: failed, ...rest } = state
    reportState.current?.({ ...rest, failed: failed !== null })
  }, [state])

  const shownUrl = state?.url || url
  const openOutside = async () => {
    if ((await openInDefaultBrowser(shownUrl)) !== null)
      notify({ message: `Could not open ${shownUrl} in the default browser.` })
  }
  return (
    <div className="iv-web-page" data-testid="web-page">
      {bar && bridge !== null && (
        <WebPageBar
          url={shownUrl}
          loading={state?.loading ?? true}
          canGoBack={state?.canGoBack ?? false}
          canGoForward={state?.canGoForward ?? false}
          onBack={() => bridge.act(key, "back")}
          onForward={() => bridge.act(key, "forward")}
          onReload={() => bridge.act(key, "reload")}
          onStop={() => bridge.act(key, "stop")}
          onNavigate={(address) => {
            bridge.navigate(key, address)
            bridge.act(key, "focus")
          }}
          onOpenOutside={() => void openOutside()}
        />
      )}
      <div ref={element} className="iv-web-page__page">
        {bridge === null ? (
          <EmptyMessage>Web pages open only in the desktop app.</EmptyMessage>
        ) : failure !== null ? (
          <div className="iv-web-page__failure">
            <ErrorMessage
              message={pageFailureMessage(failure, shownUrl)}
              onRetry={() => bridge.act(key, "reload")}
            />
          </div>
        ) : image !== null ? (
          <img className="iv-web-page__capture" src={image} alt="" />
        ) : null}
      </div>
    </div>
  )
}
