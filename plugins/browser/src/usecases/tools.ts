import type { AgentToolResult, Json } from "@ivin/plugin-api/server"
import { pageKeyOfParams } from "../rules/page-key.ts"
import { pageIdOfKey } from "../rules/site.ts"
import { ensureSiteAllowed } from "./allow-site.ts"
import {
  finishNavigationIfBlocked,
  followRedirects,
  listSessionPages,
  resolveSessionPage,
} from "./pages.ts"
import { allowedHostsFor, type BrowserState } from "./state.ts"

type Args = Readonly<Record<string, Json>>

const argsOf = (value: Json): Args =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Args) : {}

const requireSession = (sessionId: string | null): string => {
  if (sessionId === null) throw new Error("Browser tools require a session.")
  return sessionId
}

const requireString = (args: Args, name: string): string => {
  const value = args[name]
  if (typeof value !== "string" || value === "") {
    throw new Error(`Missing required string argument "${name}".`)
  }
  return value
}

const optionalString = (args: Args, name: string): string | undefined => {
  const value = args[name]
  return typeof value === "string" && value !== "" ? value : undefined
}

export const registerBrowserTools = (state: BrowserState): (() => void) => {
  const { ctx } = state
  const disposers: Array<() => void> = []

  const add = (
    id: string,
    description: string,
    input: { readonly [key: string]: Json },
    run: (args: Args, sessionId: string, signal: AbortSignal) => Promise<Json>,
  ) => {
    disposers.push(
      ctx.commands.register(
        id,
        (raw, { sessionId, signal }) => run(argsOf(raw), requireSession(sessionId), signal),
        {
          description,
          input,
        },
      ),
    )
  }

  add(
    "list_pages",
    "List web pages open in this session.",
    { type: "object", properties: {} },
    async (_args, sessionId) => ({ pages: await listSessionPages(state, sessionId) }),
  )

  add(
    "new_page",
    "Open a new web page in this session at the given URL.",
    {
      type: "object",
      properties: { url: { type: "string", description: "The http or https URL to open." } },
      required: ["url"],
    },
    async (args, sessionId, signal) => {
      const url = requireString(args, "url")
      await ensureSiteAllowed(state, sessionId, url, signal)
      const pageId = crypto.randomUUID()
      const { key } = pageKeyOfParams(sessionId, { url, pageId })
      let project: string | undefined
      if (state.storagePerProject) {
        const session = await ctx.sessions.get(sessionId)
        project = session?.projectPath
      }
      // Open and guard the page before mounting the UI view, so a redirect cannot bypass site approval.
      let landed: { readonly url: string; readonly title: string }
      try {
        const opened = await ctx.webPages.open(key, url, {
          ...(project === undefined ? {} : { project }),
          allowedHosts: allowedHostsFor(state, sessionId),
        })
        landed = await followRedirects(state, sessionId, key, opened, signal)
      } catch (error) {
        await ctx.webPages.close(key).catch(() => undefined)
        throw error
      }
      await ctx.views.open(sessionId, "browser/page", { url, pageId })
      return { pageId, url: landed.url, title: landed.title }
    },
  )

  add(
    "navigate",
    "Navigate an open web page in this session to a new URL.",
    {
      type: "object",
      properties: {
        pageId: { type: "string", description: "Page id from browser_list_pages." },
        url: { type: "string", description: "The http or https URL to navigate to." },
      },
      required: ["url"],
    },
    async (args, sessionId, signal) => {
      const url = requireString(args, "url")
      const page = await resolveSessionPage(state, sessionId, optionalString(args, "pageId"))
      await ensureSiteAllowed(state, sessionId, url, signal)
      const nav = await ctx.webPages.navigate(page.key, url, {
        allowedHosts: allowedHostsFor(state, sessionId),
      })
      const landed = await followRedirects(state, sessionId, page.key, nav, signal)
      return { pageId: pageIdOfKey(sessionId, page.key), url: landed.url, title: landed.title }
    },
  )

  add(
    "snapshot",
    "Read the accessibility tree of a web page in this session, with refs for click, type and press.",
    {
      type: "object",
      properties: {
        pageId: { type: "string", description: "Page id from browser_list_pages." },
      },
    },
    async (args, sessionId, signal) => {
      const page = await resolveSessionPage(state, sessionId, optionalString(args, "pageId"))
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.snapshot(page.key, {
        allowedHosts: allowedHostsFor(state, sessionId),
      })
      return {
        pageId: pageIdOfKey(sessionId, page.key),
        url: result.url,
        title: result.title,
        snapshot: result.snapshot,
      }
    },
  )

  add(
    "read_text",
    "Read the visible text of a web page in this session.",
    {
      type: "object",
      properties: {
        pageId: { type: "string", description: "Page id from browser_list_pages." },
      },
    },
    async (args, sessionId, signal) => {
      const page = await resolveSessionPage(state, sessionId, optionalString(args, "pageId"))
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.readText(page.key, {
        allowedHosts: allowedHostsFor(state, sessionId),
      })
      return {
        pageId: pageIdOfKey(sessionId, page.key),
        url: result.url,
        title: result.title,
        text: result.text,
      }
    },
  )

  add(
    "screenshot",
    "Take a PNG screenshot of a web page in this session.",
    {
      type: "object",
      properties: {
        pageId: { type: "string", description: "Page id from browser_list_pages." },
      },
    },
    async (args, sessionId, signal): Promise<AgentToolResult> => {
      const page = await resolveSessionPage(state, sessionId, optionalString(args, "pageId"))
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const image = await ctx.webPages.screenshot(page.key, {
        allowedHosts: allowedHostsFor(state, sessionId),
      })
      return {
        content: [{ type: "image", data: image.data, mimeType: image.mimeType }],
      }
    },
  )

  add(
    "console",
    "Read the console messages logged by a web page in this session.",
    {
      type: "object",
      properties: {
        pageId: { type: "string", description: "Page id from browser_list_pages." },
      },
    },
    async (args, sessionId, signal) => {
      const page = await resolveSessionPage(state, sessionId, optionalString(args, "pageId"))
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.console(page.key, {
        allowedHosts: allowedHostsFor(state, sessionId),
      })
      return {
        pageId: pageIdOfKey(sessionId, page.key),
        url: result.url,
        messages: result.messages.map((m) => ({
          level: m.level,
          text: m.text,
          source: m.source,
          line: m.line,
        })),
      }
    },
  )

  add(
    "click",
    "Click an element on a web page in this session, identified by its ref from browser_snapshot.",
    {
      type: "object",
      properties: {
        pageId: { type: "string", description: "Page id from browser_list_pages." },
        ref: { type: "string", description: "Element ref from browser_snapshot, such as e1." },
      },
      required: ["ref"],
    },
    async (args, sessionId, signal) => {
      const ref = requireString(args, "ref")
      const page = await resolveSessionPage(state, sessionId, optionalString(args, "pageId"))
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.click(page.key, ref, {
        allowedHosts: allowedHostsFor(state, sessionId),
      })
      const landed = await finishNavigationIfBlocked(
        state,
        sessionId,
        page.key,
        signal,
        result.navigatedTo,
      )
      return {
        pageId: pageIdOfKey(sessionId, page.key),
        url: landed?.url ?? result.url,
        title: landed?.title ?? result.title,
      }
    },
  )

  add(
    "type",
    "Type text into an element on a web page in this session, identified by its ref from browser_snapshot.",
    {
      type: "object",
      properties: {
        pageId: { type: "string", description: "Page id from browser_list_pages." },
        ref: { type: "string", description: "Element ref from browser_snapshot, such as e1." },
        text: { type: "string", description: "The text to type." },
        clear: { type: "boolean", description: "Clear existing value before typing." },
        submit: { type: "boolean", description: "Press Enter after typing." },
      },
      required: ["ref", "text"],
    },
    async (args, sessionId, signal) => {
      const ref = requireString(args, "ref")
      const text = typeof args["text"] === "string" ? args["text"] : null
      if (text === null) throw new Error('Missing required string argument "text".')
      const page = await resolveSessionPage(state, sessionId, optionalString(args, "pageId"))
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.type(page.key, ref, text, {
        ...(args["clear"] === true ? { clear: true } : {}),
        ...(args["submit"] === true ? { submit: true } : {}),
        allowedHosts: allowedHostsFor(state, sessionId),
      })
      const landed = await finishNavigationIfBlocked(
        state,
        sessionId,
        page.key,
        signal,
        result.navigatedTo,
      )
      return {
        pageId: pageIdOfKey(sessionId, page.key),
        url: landed?.url ?? result.url,
        title: landed?.title ?? result.title,
      }
    },
  )

  add(
    "press",
    "Press a keyboard key on a web page in this session, optionally focusing an element by ref first.",
    {
      type: "object",
      properties: {
        pageId: { type: "string", description: "Page id from browser_list_pages." },
        ref: { type: "string", description: "Optional element ref to focus first." },
        key: { type: "string", description: "Key name, such as Enter, Tab, Escape, ArrowDown." },
      },
      required: ["key"],
    },
    async (args, sessionId, signal) => {
      const keyName = requireString(args, "key")
      const ref = optionalString(args, "ref")
      const page = await resolveSessionPage(state, sessionId, optionalString(args, "pageId"))
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.press(page.key, keyName, {
        ...(ref === undefined ? {} : { ref }),
        allowedHosts: allowedHostsFor(state, sessionId),
      })
      const landed = await finishNavigationIfBlocked(
        state,
        sessionId,
        page.key,
        signal,
        result.navigatedTo,
      )
      return {
        pageId: pageIdOfKey(sessionId, page.key),
        url: landed?.url ?? result.url,
        title: landed?.title ?? result.title,
      }
    },
  )

  add(
    "evaluate",
    "Evaluate a JavaScript expression in a web page in this session and return its JSON result.",
    {
      type: "object",
      properties: {
        pageId: { type: "string", description: "Page id from browser_list_pages." },
        expression: { type: "string", description: "JavaScript expression to evaluate." },
      },
      required: ["expression"],
    },
    async (args, sessionId, signal) => {
      const expression = requireString(args, "expression")
      const page = await resolveSessionPage(state, sessionId, optionalString(args, "pageId"))
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.evaluate(page.key, expression, {
        allowedHosts: allowedHostsFor(state, sessionId),
      })
      const landed = await finishNavigationIfBlocked(
        state,
        sessionId,
        page.key,
        signal,
        result.navigatedTo,
      )
      return {
        pageId: pageIdOfKey(sessionId, page.key),
        url: landed?.url ?? result.url,
        result: result.result ?? null,
      }
    },
  )

  return () => {
    for (const dispose of disposers.splice(0)) dispose()
  }
}
