import type { PicturePage } from "@ivin/diagram/page"
import type { ThemeScheme } from "@ivin/contracts/theme"
import { Context, Effect } from "effect"

export interface DiagramPicture {
  // The scheme the window is in, whose page was drawn.
  readonly scheme: ThemeScheme
  // A PNG in base64.
  readonly data: string
}

// Takes the picture of a page in the desktop app; null outside it, or when it fails.
export const DiagramPainter = Context.Reference<{
  readonly paint: (
    pages: Readonly<Record<ThemeScheme, PicturePage>>,
  ) => Effect.Effect<DiagramPicture | null>
}>("ivin/server/DiagramPainter", { defaultValue: () => ({ paint: () => Effect.succeed(null) }) })
