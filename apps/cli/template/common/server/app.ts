import { connectToIvin } from "@ivin/app"
import { Hono } from "hono"
import { streamSSE } from "hono/streaming"
import { mkdirSync } from "node:fs"
import { join } from "node:path"

// ivin keeps this folder across starts; a write inside the mini-app's folder would ask the user to trust it again.
export const dataDir = process.env["IVIN_APP_DATA_DIR"] ?? join(process.cwd(), ".data")
mkdirSync(dataDir, { recursive: true })

interface Theme {
  readonly tokens: Readonly<Record<string, string>>
  readonly surface: string
  readonly colorScheme: string
}

interface Channel {
  readonly ivin: ReturnType<typeof connectToIvin>
  theme: Theme | null
  readonly listeners: Set<(theme: Theme) => void>
}

// Edit mode reloads this module on each request: the global keeps one connection to ivin.
const holder = globalThis as { __ivinChannel?: Channel }
const channel = (holder.__ivinChannel ??= (() => {
  const created: Channel = { ivin: connectToIvin(), theme: null, listeners: new Set() }
  created.ivin.onThemeChanged((theme) => {
    created.theme = theme
    for (const listener of created.listeners) listener(theme)
  })
  return created
})())

// Registered on each load, so an edit of a handler replaces the previous one.
channel.ivin.onCommand("greet", () => channel.ivin.notify("Hello from __NAME__."))

export const app = new Hono()

app.get("/api/hello", (context) => context.json({ message: "Hello from the backend of __NAME__." }))

app.get("/api/theme", (context) =>
  streamSSE(context, async (stream) => {
    const send = (theme: Theme) => stream.writeSSE({ data: JSON.stringify(theme) })
    if (channel.theme) await send(channel.theme)
    channel.listeners.add(send)
    stream.onAbort(() => void channel.listeners.delete(send))
    await new Promise<void>((resolve) => stream.onAbort(resolve))
  }),
)

app.post("/api/send-to-agent", async (context) => {
  // Another site's page cannot send JSON here without a CORS preflight, which this server never allows.
  if (!context.req.header("content-type")?.startsWith("application/json")) {
    return context.json({ error: "Send JSON." }, 415)
  }
  const { text } = await context.req.json<{ text: string }>()
  try {
    const { sessionId } = await channel.ivin.proposeToComposer(text)
    return context.json({ sessionId })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return context.json({ error: message }, channel.ivin.insideIvin ? 502 : 503)
  }
})
