import type { Diagram } from "@ivin/contracts/diagram"
import { expect, test } from "vitest"
import { diagramColors } from "./colors.ts"
import { diagramPage } from "./page.ts"

const colors = diagramColors({
  scheme: "dark",
  window: { darkTheme: "forest", lightTheme: "forest" },
  project: null,
  user: [],
})

test("an exported page fetches nothing, runs nothing and holds colour values", () => {
  const attack = `</title><script>alert(1)</script><img src="https://x.test/a" onerror='a'>`
  const diagram: Diagram = {
    title: attack,
    cards: [
      { id: "a", title: "A", icon: "app", lines: [{ text: attack, category: attack }] },
      { id: "b", title: "B", main: true, steps: [attack] },
    ],
    links: [{ from: "a", to: "b", label: attack }],
  }
  const page = diagramPage(diagram, colors)
  expect(page).not.toMatch(/<script|<img|<link|--iv-|url\((?!#)/)
  expect(page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/)?.[1]).toBe(
    "default-src 'none'; style-src 'unsafe-inline'",
  )
})
