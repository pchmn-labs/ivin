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
    .slice(0, 60) || "diagram"

// In the temporary folder, never a path the agent names: ivin's tools run without its harness asking the user.
const writePage = (title: string, html: string) =>
  Effect.tryPromise({
    try: async () => {
      const file = join(await mkdtemp(join(tmpdir(), "ivin-diagram-")), `${fileNameOf(title)}.html`)
      await writeFile(file, html)
      return file
    },
    catch: () =>
      new CommandFailed({ reason: "failed", message: "The diagram's file could not be written." }),
  })

export const drawDiagram = (
  sessionId: string,
  diagram: Readonly<Record<string, unknown>>,
  exported: boolean,
) =>
  Effect.gen(function* () {
    const { client } = yield* Server
    const { picture, html } = yield* client["session.drawDiagram"]({
      sessionId,
      diagram,
      show: !exported,
    }).pipe(
      Effect.catchTags({
        SessionNotFound: () => sessionNotFound(sessionId),
        DiagramRefused: ({ problems }) =>
          Effect.fail(
            new CommandFailed({
              reason: "diagramRefused",
              message: `The diagram was not drawn. ${problems.join(" ")}`,
            }),
          ),
      }),
    )
    const text = exported
      ? `Wrote the diagram to ${yield* writePage(String(diagram["title"]), html)}, a web page with no script and nothing to fetch. It was not added to the transcript.`
      : `The user sees this diagram in the transcript.${picture === null ? "" : " Here is its picture; the arrows stand for the moving dots."} To correct it, call the tool again with the same title.`
    return [
      { type: "text", text },
      ...(picture === null
        ? []
        : [{ type: "image", data: picture, mimeType: "image/png" } as const]),
    ] satisfies McpContent[]
  })
