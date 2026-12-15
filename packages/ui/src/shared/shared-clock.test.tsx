import { useNow } from "@ivin/plugin-api/ui"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"

const Clock = ({ period }: { period: number }) => <span data-testid="clock">{useNow(period)}</span>

const setHidden = (hidden: boolean) => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: hidden ? "hidden" : "visible",
  })
  document.dispatchEvent(new Event("visibilitychange"))
}

beforeEach(() => vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] }))
afterEach(() => {
  setHidden(false)
  vi.useRealTimers()
})

test("50 subscribers of one period run one timer, and none while the window is hidden", async () => {
  const setIntervalSpy = vi.spyOn(globalThis, "setInterval")
  const clearIntervalSpy = vi.spyOn(globalThis, "clearInterval")
  const screen = await render(
    <>
      {Array.from({ length: 50 }, (_, i) => (
        <Clock key={i} period={31_000} />
      ))}
    </>,
  )
  await expect.element(screen.getByTestId("clock").first()).toBeInTheDocument()
  await vi.waitFor(() => expect(setIntervalSpy).toHaveBeenCalledTimes(1))
  expect(vi.getTimerCount()).toBe(1)

  setHidden(true)
  expect(vi.getTimerCount()).toBe(0)
  expect(clearIntervalSpy).toHaveBeenCalledTimes(1)
})

test("each period has its own timer, and the last unsubscribe stops it", async () => {
  const screen = await render(
    <>
      <Clock period={1000} />
      <Clock period={1000} />
      <Clock period={15_000} />
    </>,
  )
  await expect.element(screen.getByTestId("clock").first()).toBeInTheDocument()
  expect(vi.getTimerCount()).toBe(2)
  await screen.unmount()
  expect(vi.getTimerCount()).toBe(0)
})

test("showing the window again updates the time at once and restarts the one timer", async () => {
  const screen = await render(<Clock period={32_000} />)
  await expect.element(screen.getByTestId("clock")).toBeInTheDocument()
  const shown = () => Number(screen.getByTestId("clock").element().textContent)
  const before = shown()
  setHidden(true)
  vi.setSystemTime(before + 10 * 60_000)
  expect(shown()).toBe(before)
  setHidden(false)
  await expect.element(screen.getByTestId("clock")).toHaveTextContent(String(before + 10 * 60_000))
  expect(vi.getTimerCount()).toBe(1)
})

test("a clock mounted after its period's timer stopped first renders the time now, not the last tick", async () => {
  const first = await render(<Clock period={33_000} />)
  await expect.element(first.getByTestId("clock")).toBeInTheDocument()
  await first.unmount()
  const later = Date.now() + 10 * 60_000
  vi.setSystemTime(later)
  const rendered: number[] = []
  const Recorder = () => {
    const now = useNow(33_000)
    rendered.push(now)
    return null
  }
  await render(<Recorder />)
  expect(rendered[0]).toBe(later)
})
