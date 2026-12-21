import { expect, test } from "vitest"
import { agentOverlayHtml, agentOverlayLookOf } from "./agent-overlay-page.ts"

test("the overlay takes only the listed tokens, and no value can end its style sheet", () => {
  const look = agentOverlayLookOf({
    "--iv-accent": "#a9d9a0",
    "--iv-shadow-overlay": "0 8px 24px rgba(0, 0, 0, 0.45)",
    "--iv-font-sans": '-apple-system, "SF Pro Text", sans-serif',
    "--iv-text": "red;}</style><script>alert(1)</script>",
    "--iv-other": "blue",
  })
  expect(look).toEqual({
    "--iv-accent": "#a9d9a0",
    "--iv-shadow-overlay": "0 8px 24px rgba(0, 0, 0, 0.45)",
    "--iv-font-sans": '-apple-system, "SF Pro Text", sans-serif',
  })
  expect(agentOverlayHtml(look)).not.toContain("alert(1)")
})
