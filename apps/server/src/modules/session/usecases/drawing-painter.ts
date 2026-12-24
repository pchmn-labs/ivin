import type { ThemeScheme } from "@ivin/contracts/theme"
import { Context, Effect } from "effect"

export interface DrawingPicture {
  // The scheme the window is in, whose page was drawn.
  readonly scheme: ThemeScheme
  // A PNG in base64; null when the page has no height.
  readonly data: string | null
}

// Takes the picture of a page in the desktop app; null outside it, or when it fails.
export const DrawingPainter = Context.Reference<{
  readonly paint: (
    pages: Readonly<Record<ThemeScheme, string>>,
  ) => Effect.Effect<DrawingPicture | null>
}>("ivin/server/DrawingPainter", { defaultValue: () => ({ paint: () => Effect.succeed(null) }) })
