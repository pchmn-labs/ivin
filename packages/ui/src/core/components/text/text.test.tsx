import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { Text } from "./text.tsx"

test("a truncated text fades out at its end once it is cut, and not while it fits", async () => {
  await render(
    <div style={{ width: 120 }}>
      <Text truncate data-testid="cut">
        a sentence long enough to be cut by its box
      </Text>
      <Text truncate data-testid="fits">
        short
      </Text>
    </div>,
  )
  const cut = page.getByTestId("cut").element() as HTMLElement
  const fits = page.getByTestId("fits").element() as HTMLElement
  expect(cut.scrollWidth).toBeGreaterThan(cut.clientWidth)
  expect(getComputedStyle(cut).textOverflow).not.toBe("ellipsis")
  await expect.poll(() => getComputedStyle(cut).maskImage).toContain("to right")
  expect(getComputedStyle(fits).maskImage).toBe("none")
})
