import type { WebPageProps } from "@ivin/plugin-api/ui"
import { useEffect, useImperativeHandle, useRef, useState } from "react"
import { EmptyMessage, ErrorMessage, Icon } from "@ivin/kit"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { openInDefaultBrowser } from "../adapters/open-external.ts"
import { holdWebPage, webPagesBridge } from "../adapters/web-pages.ts"
import { useLastLook } from "../hooks/use-last-look.ts"
import { useWebPageFrame } from "../hooks/use-web-page-frame.ts"
import { useWebPageState } from "../hooks/use-web-page-state.ts"
import { pageFailureMessage } from "../rules/page-failure.ts"
import { isWebLink } from "../rules/web-link.ts"
import { WebPageBar } from "./web-page-bar.tsx"
import "./web-page.css"
import {
  AGENT_FEEDBACK_PROTOTYPE,
  AgentFeedbackPrototype,
} from "../prototype/agent-feedback-prototype.tsx"

export function WebPage(props: WebPageProps) {
  return AGENT_FEEDBACK_PROTOTYPE ? (
    <AgentFeedbackPrototype url={props.url} />
  ) : (
    <LiveWebPage {...props} />
  )
}

function LiveWebPage({ url, pageKey, project, bar, onStateChange, ref }: WebPageProps) {
  const [ownKey] = useState(() => `page:${crypto.randomUUID()}`)
  const key = pageKey ?? ownKey
  const bridge = webPagesBridge()
  const element = useRef<HTMLDivElement>(null)
  const state = useWebPageState(key)
  const failure = state?.failure ?? null
  const waking = state?.waking === true
  const lastLook = useLastLook(key, waking)

  useEffect(() => holdWebPage(key, pageKey !== undefined), [key, pageKey])
  const [typed, setTyped] = useState<string | null>(null)
  const address = isWebLink(url) ? url : (typed ?? url)
  const blank = !isWebLink(address) && state === undefined
  const loaded = useRef<{ key: string; url: string } | null>(null)
  useEffect(() => {
    const last = loaded.current
    if (bridge === null || (last?.key === key && last.url === address)) return
    // The first address creates the page, or finds the kept one as it was; a later one loads.
    if (last?.key !== key) bridge.open(key, address, project)
    else if (isWebLink(address)) bridge.navigate(key, address)
    // A blank address creates nothing, so the first one typed must still open the page.
    if (isWebLink(address)) loaded.current = { key, url: address }
  }, [bridge, key, address, project])
  // After the open above: the desktop app drops the bounds of a page it has not created yet.
  const { image } = useWebPageFrame(key, element, bridge !== null && failure === null && !blank)

  useImperativeHandle(
    ref,
    () => ({
      navigate: (target) => {
        if (!isWebLink(target)) return
        if (blank) setTyped(target)
        else bridge?.navigate(key, target)
      },
      back: () => bridge?.act(key, "back"),
      forward: () => bridge?.act(key, "forward"),
      reload: () => bridge?.act(key, "reload"),
      stop: () => bridge?.act(key, "stop"),
      focus: () => bridge?.act(key, "focus"),
    }),
    [bridge, key, blank],
  )

  const reportState = useRef(onStateChange)
  useEffect(() => {
    reportState.current = onStateChange
  })
  useEffect(() => {
    if (state === undefined) return
    const { failure: failed, waking: _waking, agent: _agent, ...rest } = state
    reportState.current?.({ ...rest, failed: failed !== null })
  }, [state])

  const shownUrl = state?.url || address
  const openOutside = async () => {
    if ((await openInDefaultBrowser(shownUrl)) !== null)
      notify({ message: `Could not open ${shownUrl} in the default browser.` })
  }
  return (
    <div className="iv-web-page" data-testid="web-page">
      {bar && bridge !== null && (
        <WebPageBar
          url={shownUrl}
          agent={state?.agent ?? null}
          loading={state?.loading ?? !blank}
          canGoBack={state?.canGoBack ?? false}
          canGoForward={state?.canGoForward ?? false}
          onBack={() => bridge.act(key, "back")}
          onForward={() => bridge.act(key, "forward")}
          onReload={() => bridge.act(key, "reload")}
          onStop={() => bridge.act(key, "stop")}
          onNavigate={(typedAddress) => {
            if (blank) return setTyped(typedAddress)
            bridge.navigate(key, typedAddress)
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
        ) : waking ? (
          <div className="iv-web-page__last-look">
            {lastLook !== null && <img className="iv-web-page__capture" src={lastLook} alt="" />}
            <span className="iv-web-page__waking" role="status">
              <Icon name="loader" size={12} />
              Waking up
            </span>
          </div>
        ) : image !== null ? (
          <img className="iv-web-page__capture" src={image} alt="" />
        ) : null}
      </div>
    </div>
  )
}
