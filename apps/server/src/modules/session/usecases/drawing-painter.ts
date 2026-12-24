import type { ThemeScheme } from "@ivin/contracts/theme"
import { Context, Effect } from "effect"

export type DrawingPicture =
  // `scheme` is the one the window is in, whose page was drawn; `data` is a PNG in base64.
  | { readonly type: "taken"; readonly scheme: ThemeScheme; readonly data: string }
  // The page has no height.
  | { readonly type: "empty" }
  | { readonly type: "failed" }

// Takes the picture of a page in the desktop app; null outside it.
export const DrawingPainter = Context.Reference<{
  readonly paint: (
    pages: Readonly<Record<ThemeScheme, string>>,
  ) => Effect.Effect<DrawingPicture | null>
}>("ivin/server/DrawingPainter", { defaultValue: () => ({ paint: () => Effect.succeed(null) }) })
