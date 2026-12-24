import { findTheme } from "@ivin/contracts/builtin-themes"
import { drawingPage, DrawingRefused, type ShownDrawing } from "@ivin/contracts/drawing"
import { SessionNotFound } from "@ivin/contracts/session"
import { DEFAULT_THEME_ID, type ThemeScheme } from "@ivin/contracts/theme"
import { themeTokens } from "@ivin/contracts/theme-colors"
import { Effect, Option, Stream } from "effect"
import { CurrentSettings } from "../../setting/usecases/current-settings.ts"
import { watchThemes } from "../../theme/usecases/watch-themes.ts"
import { readDrawing } from "../rules/read-drawing.ts"
import { DrawingPainter } from "./drawing-painter.ts"
import { SessionRuns } from "./session-runs.ts"
import { SessionStore } from "./session-store.ts"

export const showDrawing = (sessionId: string, title: string, html: string, show: boolean) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    if (session === null) return yield* new SessionNotFound({ sessionId })
    const read = readDrawing(title, html)
    if ("problem" in read) return yield* new DrawingRefused(read)
    const { drawing } = read

    const { window } = yield* (yield* CurrentSettings).get
    const user = Option.getOrElse(yield* Stream.runHead(watchThemes), () => [])
    const pageIn = (scheme: ThemeScheme) => {
      const id = scheme === "dark" ? window.darkTheme : window.lightTheme
      const variant = findTheme(id, user)?.[scheme] ?? findTheme(DEFAULT_THEME_ID, [])![scheme]!
      const tokens = themeTokens(scheme, variant)
      return drawingPage(drawing, { scheme, valueOf: (token) => tokens[token]! }, true)
    }
    const pages = { dark: pageIn("dark"), light: pageIn("light") }
    const picture = yield* (yield* DrawingPainter).paint(pages)
    if (picture?.data === null)
      return yield* new DrawingRefused({
        problem: "html draws nothing: its content has no height.",
      })

    if (show) yield* (yield* SessionRuns).record(session, { type: "drawing", drawing, raw: null })
    return {
      picture: picture?.data ?? null,
      page: pages[picture?.scheme ?? (window.colorScheme === "dark" ? "dark" : "light")],
    } satisfies ShownDrawing
  })
