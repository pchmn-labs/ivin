import { RegistryContext, useAtom } from "@effect/atom-react"
import { subViewKey, type SubView } from "@ivin/contracts/tab"
import { createContext, useCallback, useContext, useEffect, useRef } from "react"
import { Button } from "../../../core/components/button/button.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { Menu } from "../../../core/components/menu/menu.tsx"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { closingOf, confirmViewClosing } from "../atoms/confirm-closing.ts"
import { WINDOW_OWNER } from "../atoms/view-lives.ts"
import { windowViewAtom } from "../atoms/window-view.ts"
import { useMoveOutsideSessionTo } from "../hooks/use-move-to.ts"
import { useViewLook } from "../hooks/use-view-look.tsx"
import { ViewBody } from "./view-body.tsx"
import { OwnedViewLives } from "./view-lives.tsx"
import "./view-dialog.css"
import "./window-view.css"

// The `window` view's name, which its layout stores its sidebar's width under.
export const WindowViewContext = createContext<string | null>(null)

export function useCloseWindowView() {
  const registry = useContext(RegistryContext)
  const [view, setView] = useAtom(windowViewAtom)
  return useCallback(async () => {
    if (view === null || !(await confirmViewClosing(registry, WINDOW_OWNER, view))) return
    const closing = closingOf(registry, WINDOW_OWNER, view)
    setView(null)
    closing?.onClose?.()
  }, [registry, view, setView])
}

// Its own component: reading the view's live title must not re-render the hook that publishes it.
function WindowViewTitle({ view }: { view: SubView }) {
  const { label } = useViewLook(WINDOW_OWNER, view)
  const moveTo = useMoveOutsideSessionTo(view, "window")
  return moveTo.length === 0 ? (
    <h1 className="iv-window-view__title" data-view-tab={subViewKey(view)}>
      {label}
    </h1>
  ) : (
    <h1 className="iv-window-view__title">
      <Menu
        items={moveTo}
        trigger={
          <button
            type="button"
            className="iv-view-dialog__title-button"
            data-view-tab={subViewKey(view)}
            data-movable=""
          >
            {label}
            <Icon name="chevron-down" size={14} />
          </button>
        }
      />
    </h1>
  )
}

// Covers the whole window, as the settings page does: the app draws only its top bar.
export function WindowViewFrame({ view, windowLayout }: { view: SubView; windowLayout: string }) {
  const close = useCloseWindowView()
  const frame = useRef<HTMLDivElement>(null)
  useCommandHandler("view.closeWindow", () => void close())
  useEffect(() => {
    if (!frame.current?.contains(document.activeElement)) frame.current?.focus()
  }, [view])
  return (
    <div
      ref={frame}
      className="iv-app iv-app--empty"
      data-window-layout={windowLayout}
      data-keybinding-area="windowView"
      tabIndex={-1}
    >
      <main className="iv-app__main iv-window-view" data-view-frame="window">
        <header className="iv-main-top-bar iv-window-view__bar">
          <span className="iv-window-view__lights" aria-hidden="true" />
          <WindowViewTitle view={view} />
          <Button variant="secondary" size="sm" onClick={() => void close()}>
            Close
          </Button>
        </header>
        <WindowViewContext value={view.view}>
          <ViewBody
            key={subViewKey(view)}
            sessionId={null}
            view={view}
            placement="window"
            close={() => void close()}
          />
        </WindowViewContext>
      </main>
      <OwnedViewLives owner={WINDOW_OWNER} sessionId={null} views={[view]} />
    </div>
  )
}
