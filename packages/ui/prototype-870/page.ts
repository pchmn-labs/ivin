// PROTOTYPE for #870, throwaway. The page around the app: the picker, the case, the width and the theme.
import { CASES, VARIANTS } from "./variants.ts"

const query = new URLSearchParams(location.search)
const params = {
  case: query.get("case") ?? "working",
  width: query.get("width") ?? "full",
  theme: query.get("theme") ?? "light",
}
const asked = Number(query.get("v"))
let current = asked >= 1 && asked <= VARIANTS.length ? asked - 1 : 0

const frame = document.querySelector("iframe")!
const picker = document.querySelector<HTMLElement>(".proto-picker")!
const highlight = picker.querySelector<HTMLElement>(".proto-picker-highlight")!
const items = [...picker.querySelectorAll<HTMLElement>(".proto-picker-item:not(.proto-picker-replay)")]

const search = () => `?${new URLSearchParams({ v: String(current + 1), ...params })}`
const moveHighlight = () => {
  const item = items[current]!
  highlight.style.width = `${item.offsetWidth}px`
  highlight.style.transform = `translateX(${item.offsetLeft}px)`
}
const mark = () => {
  items.forEach((item, i) => {
    item.toggleAttribute("data-active", i === current)
    if (i === current) item.setAttribute("aria-current", "true")
    else item.removeAttribute("aria-current")
  })
  moveHighlight()
  history.replaceState(null, "", search())
}
// The frame mounts the variant again on each message, also when it is the same one.
const mount = () => frame.contentWindow?.postMessage({ v: String(current + 1) }, location.origin)
const load = () => {
  frame.style.width = params.width === "full" ? "100%" : `${params.width}px`
  frame.src = `./frame.html${search()}`
}
// The live case plays its transcript from the start, which only a reload does.
const replay = () => (params.case === "live" ? load() : mount())
const setActive = (i: number) => {
  current = (i + VARIANTS.length) % VARIANTS.length
  mark()
  mount()
}

items.forEach((item, i) => item.addEventListener("click", () => setActive(i)))
picker.querySelector(".proto-picker-replay")!.addEventListener("click", () => replay())
addEventListener("resize", moveHighlight)

const press = (key: string) => {
  const number = Number.parseInt(key, 10)
  if (number >= 1 && number <= VARIANTS.length) setActive(number - 1)
  else if (key === "ArrowRight") setActive(current + 1)
  else if (key === "ArrowLeft") setActive(current - 1)
  else if (key === "r" || key === "R") replay()
}
addEventListener("keydown", (event) => {
  if ((event.target as Element).matches("input, textarea, select")) return
  if (event.metaKey || event.ctrlKey || event.altKey) return
  press(event.key)
})
addEventListener("message", (event: MessageEvent<{ key?: string }>) => {
  if (event.source === frame.contentWindow && event.data.key !== undefined) press(event.data.key)
})

const cases = document.querySelector<HTMLSelectElement>('[name="case"]')!
for (const [key, name] of Object.entries(CASES)) cases.add(new Option(name, key))
for (const select of document.querySelectorAll("select")) {
  const key = select.name as keyof typeof params
  select.value = params[key]
  select.onchange = () => {
    params[key] = select.value
    mark()
    if (key === "width") frame.style.width = select.value === "full" ? "100%" : `${select.value}px`
    else load()
  }
}
mark()
load()
requestAnimationFrame(() => requestAnimationFrame(() => picker.setAttribute("data-ready", "")))
