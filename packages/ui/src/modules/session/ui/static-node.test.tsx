import { useState } from "react"
import { expect, test } from "vitest"
import { staticNode } from "./static-node.ts"

function ThemeIcon({ dark, light }: { dark: string; light: string }) {
  return (
    <picture>
      <source srcSet={light} media="(prefers-color-scheme: light)" />
      <img src={dark} alt="" decoding="async" />
    </picture>
  )
}

function WithState() {
  const [shown] = useState("x")
  return <span>{shown}</span>
}

test("a plugin's icon made of tags is drawn as the same markup", () => {
  const drawn = staticNode(<ThemeIcon dark="/d.svg" light="/l.svg" />) as HTMLElement
  expect(drawn.outerHTML).toBe(
    '<picture><source srcset="/l.svg" media="(prefers-color-scheme: light)"><img src="/d.svg" alt="" decoding="async"></picture>',
  )
})

test("an icon whose component uses hooks draws nothing", () => {
  expect(staticNode(<WithState />)).toBeNull()
})
