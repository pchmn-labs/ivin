import { expect, test } from "vitest"
import { render } from "vitest-browser-react"
import { WorkingComets } from "./working-comets.tsx"

const comets = () => document.querySelector(".iv-working-comets")

test("the comets show while the agent works, and leave once it stops", async () => {
  const screen = await render(<WorkingComets working={false} />)
  expect(comets()).toBeNull()

  await screen.rerender(<WorkingComets working />)
  await expect.poll(comets).not.toBeNull()

  await screen.rerender(<WorkingComets working={false} />)
  await expect.poll(comets).toBeNull()
})

test("the comets stay when the agent starts working again while they fade out", async () => {
  const screen = await render(<WorkingComets working />)
  await screen.rerender(<WorkingComets working={false} />)
  await screen.rerender(<WorkingComets working />)
  await expect.poll(() => comets()?.hasAttribute("data-leaving")).toBe(false)
})
