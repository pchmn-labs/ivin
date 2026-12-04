import { StrictMode, useEffect, useLayoutEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import "../core/theme/tokens.css"
import "../core/theme/base.css"
import "./picker.css"
import "./prototype.css"
import { VARIANTS } from "./variants.tsx"

const theme = new URLSearchParams(location.search).get("theme")
if (theme === "light" || theme === "dark")
  document.documentElement.dataset["theme"] = `forest-${theme}`

const requested = Number.parseInt(new URLSearchParams(location.search).get("v") ?? "", 10)

function Prototype() {
  const [current, setCurrent] = useState(
    requested >= 1 && requested <= VARIANTS.length ? requested - 1 : 0,
  )
  const [mountKey, setMountKey] = useState(0)
  const [ready, setReady] = useState(false)
  const picker = useRef<HTMLElement>(null)
  const highlight = useRef<HTMLSpanElement>(null)
  const items = useRef<Array<HTMLButtonElement | null>>([])

  const select = (index: number) => {
    setCurrent(index)
    setMountKey((key) => key + 1)
    const url = new URL(location.href)
    url.searchParams.set("v", String(index + 1))
    history.replaceState(null, "", url)
  }

  useLayoutEffect(() => {
    const move = () => {
      const item = items.current[current]
      if (!item || !highlight.current) return
      highlight.current.style.width = `${item.offsetWidth}px`
      highlight.current.style.transform = `translateX(${item.offsetLeft}px)`
    }
    move()
    window.addEventListener("resize", move)
    return () => window.removeEventListener("resize", move)
  }, [current])

  useEffect(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)))
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const num = Number.parseInt(event.key, 10)
      if (num >= 1 && num <= VARIANTS.length) select(num - 1)
      else if (event.key === "ArrowRight") select((current + 1) % VARIANTS.length)
      else if (event.key === "ArrowLeft") select((current - 1 + VARIANTS.length) % VARIANTS.length)
      else if (event.key === "r" || event.key === "R") setMountKey((key) => key + 1)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  })

  const Variant = VARIANTS[current]!.render
  return (
    <>
      <main className="proto-stage" key={mountKey}>
        <Variant />
      </main>
      <nav
        ref={picker}
        className="proto-picker"
        aria-label="Prototype variants"
        {...(ready && { "data-ready": "" })}
      >
        <span ref={highlight} className="proto-picker-highlight" aria-hidden="true" />
        {VARIANTS.map((variant, index) => (
          <button
            key={variant.name}
            ref={(element) => {
              items.current[index] = element
            }}
            type="button"
            className="proto-picker-item"
            {...(index === current && { "data-active": "", "aria-current": "true" })}
            onClick={() => select(index)}
          >
            {variant.name}
          </button>
        ))}
        <span className="proto-picker-divider" aria-hidden="true" />
        <button
          type="button"
          className="proto-picker-item proto-picker-replay"
          aria-label="Replay animation (R)"
          onClick={() => setMountKey((key) => key + 1)}
        >
          ↻
        </button>
      </nav>
    </>
  )
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Prototype />
  </StrictMode>,
)
