import { checkDiagram, DiagramRefused, type DrawnDiagram } from "@ivin/contracts/diagram"
import { SessionNotFound } from "@ivin/contracts/session"
import type { ThemeScheme } from "@ivin/contracts/theme"
import { diagramColors } from "@ivin/diagram/colors"
import { diagramPage, picturePage } from "@ivin/diagram/page"
import { Effect, Option, Stream } from "effect"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { CurrentSettings } from "../../setting/usecases/current-settings.ts"
import { watchThemes } from "../../theme/usecases/watch-themes.ts"
import { DiagramPainter } from "./diagram-painter.ts"
import { SessionRuns } from "./session-runs.ts"
import { SessionStore } from "./session-store.ts"

export const drawDiagram = (sessionId: string, given: unknown, show: boolean) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    if (session === null) return yield* new SessionNotFound({ sessionId })
    const check = checkDiagram(given)
    if (!check.ok) return yield* new DiagramRefused({ problems: check.problems })
    const { diagram } = check
    if (show) yield* (yield* SessionRuns).record(session, { type: "diagram", diagram, raw: null })

    const { window } = yield* (yield* CurrentSettings).get
    const { diagramTheme } = yield* (yield* ProjectStore).defaults(session.projectPath)
    const user = Option.getOrElse(yield* Stream.runHead(watchThemes), () => [])
    const colors = (scheme: ThemeScheme) =>
      diagramColors({ scheme, window, project: diagramTheme, user })
    const picture = yield* (yield* DiagramPainter).paint({
      dark: picturePage(diagram, colors("dark")),
      light: picturePage(diagram, colors("light")),
    })
    const scheme = picture?.scheme ?? (window.colorScheme === "dark" ? "dark" : "light")
    return {
      picture: picture?.data ?? null,
      html: diagramPage(diagram, colors(scheme)),
    } satisfies DrawnDiagram
  })
