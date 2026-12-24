import { Effect } from "effect"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { CommandFailed } from "./command.ts"
import { Server } from "./connection.ts"
import type { McpContent } from "./mcp-tools.ts"
import { sessionNotFound } from "./session-annotation.ts"

const fileNameOf = (title: string) =>
  title
    .normalize("NFKD")
    .replaceAll(/\p{Mark}/gu, "")
    .replaceAll(/[^A-Za-z0-9]+/g, "-")
    .replaceAll(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, 60) || "drawing"

// In the temporary folder, never a path the agent names: ivin's tools run without its harness asking the user.
const writePage = (title: string, html: string) =>
  Effect.tryPromise({
    try: async () => {
      const file = join(await mkdtemp(join(tmpdir(), "ivin-drawing-")), `${fileNameOf(title)}.html`)
      await writeFile(file, html)
      return file
    },
    catch: () =>
      new CommandFailed({ reason: "failed", message: "The drawing's file could not be written." }),
  })

export const showDrawing = (sessionId: string, title: string, html: string, exported: boolean) =>
  Effect.gen(function* () {
    const { client } = yield* Server
    const { picture, page } = yield* client["session.showDrawing"]({
      sessionId,
      title,
      html,
      show: !exported,
    }).pipe(
      Effect.catchTags({
        SessionNotFound: () => sessionNotFound(sessionId),
        DrawingRefused: ({ problem }) =>
          Effect.fail(
            new CommandFailed({
              reason: "drawingRefused",
              message: `ivin did not show the drawing: ${problem}`,
            }),
          ),
      }),
    )
    const text = exported
      ? `Wrote the drawing to ${yield* writePage(title, page)}, a web page with no script and nothing to fetch. It was not added to the transcript.`
      : `The user sees this drawing in the transcript.${picture === null ? "" : " Here is its picture."} To correct it, call the tool again with the same title.`
    return [
      { type: "text", text },
      ...(picture === null
        ? []
        : [{ type: "image", data: picture, mimeType: "image/png" } as const]),
    ] satisfies McpContent[]
  })
