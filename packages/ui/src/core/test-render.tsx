import { useEffect, type ReactNode } from "react"
import { vi } from "vitest"
import type * as BrowserReact from "vitest-browser-react"

function Drawn({ onDrawn }: { onDrawn?: () => void }) {
  useEffect(() => onDrawn?.())
  return null
}

// Last sibling: its effect runs after every effect of the same commit.
const withDrawn = (ui: ReactNode, onDrawn?: () => void) => (
  <>
    {ui}
    <Drawn {...(onDrawn && { onDrawn })} />
  </>
)

vi.mock("vitest-browser-react", async (importOriginal) => {
  const original = await importOriginal<typeof BrowserReact>()
  const render: typeof original.render = async (ui, options) => {
    let onDrawn = () => {}
    const drawn = new Promise<void>((resolve) => (onDrawn = resolve))
    const result = await original.render(withDrawn(ui, onDrawn), options)
    await drawn
    // The same tree shape as the first render, or React would mount the new one from scratch.
    return { ...result, rerender: (next) => result.rerender(withDrawn(next)) }
  }
  return { ...original, render }
})
