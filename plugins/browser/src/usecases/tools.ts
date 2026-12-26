import type {
  Json,
  MethodArgs,
  MethodCaller,
  MethodResult,
  PluginMethods,
} from "@ivin/plugin-api/server"
import { pageKeyOfParams } from "../rules/page-key.ts"
import { pageIdOfKey } from "../rules/site.ts"
import { ensureSiteAllowed } from "./allow-site.ts"
import {
  finishNavigationIfBlocked,
  followRedirects,
  listSessionPages,
  resolveSessionPage,
} from "./pages.ts"
import { driveOptionsFor, type BrowserState } from "./state.ts"

type BrowserMethod = Extract<keyof PluginMethods, `browser.${string}`>
type ShortName = BrowserMethod extends `browser.${infer Name}` ? Name : never

const sessionOf = (caller: MethodCaller): string => {
  const sessionId = caller.kind === "agent" || caller.kind === "cli" ? caller.sessionId : null
  if (sessionId === null) throw new Error("Browser tools require a session.")
  return sessionId
}

export const registerBrowserTools = (state: BrowserState): (() => void) => {
  const { ctx } = state
  const disposers: Array<() => void> = []

  const add = <N extends ShortName>(
    name: N,
    description: string,
    schema: { readonly [key: string]: Json },
    run: (
      args: MethodArgs<`browser.${N}`>,
      sessionId: string,
      signal: AbortSignal,
    ) => Promise<MethodResult<`browser.${N}`>>,
  ) => {
    disposers.push(
      ctx.methods.register<`browser.${N}`>(
        // TypeScript cannot tell N from `browser.${N}` while N is generic.
        name as never,
        { description, args: schema, agentTool: true },
        (args, { caller, signal }) => run(args, sessionOf(caller), signal),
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
      properties: {
        url: { type: "string", minLength: 1, description: "The http or https URL to open." },
      },
      required: ["url"],
    },
    async (args, sessionId, signal) => {
      const { url } = args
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
          ...(await driveOptionsFor(state, sessionId, signal)),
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
        url: { type: "string", minLength: 1, description: "The http or https URL to navigate to." },
      },
      required: ["url"],
    },
    async (args, sessionId, signal) => {
      const { url } = args
      const page = await resolveSessionPage(state, sessionId, args.pageId || undefined)
      await ensureSiteAllowed(state, sessionId, url, signal)
      const nav = await ctx.webPages.navigate(
        page.key,
        url,
        await driveOptionsFor(state, sessionId, signal),
      )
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
      const page = await resolveSessionPage(state, sessionId, args.pageId || undefined)
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.snapshot(
        page.key,
        await driveOptionsFor(state, sessionId, signal),
      )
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
      const page = await resolveSessionPage(state, sessionId, args.pageId || undefined)
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.readText(
        page.key,
        await driveOptionsFor(state, sessionId, signal),
      )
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
    async (args, sessionId, signal) => {
      const page = await resolveSessionPage(state, sessionId, args.pageId || undefined)
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const image = await ctx.webPages.screenshot(
        page.key,
        await driveOptionsFor(state, sessionId, signal),
      )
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
      const page = await resolveSessionPage(state, sessionId, args.pageId || undefined)
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.console(
        page.key,
        await driveOptionsFor(state, sessionId, signal),
      )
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
        ref: {
          type: "string",
          minLength: 1,
          description: "Element ref from browser_snapshot, such as e1.",
        },
      },
      required: ["ref"],
    },
    async (args, sessionId, signal) => {
      const { ref } = args
      const page = await resolveSessionPage(state, sessionId, args.pageId || undefined)
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.click(
        page.key,
        ref,
        await driveOptionsFor(state, sessionId, signal),
      )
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
        ref: {
          type: "string",
          minLength: 1,
          description: "Element ref from browser_snapshot, such as e1.",
        },
        text: { type: "string", description: "The text to type." },
        clear: { type: "boolean", description: "Clear existing value before typing." },
        submit: { type: "boolean", description: "Press Enter after typing." },
      },
      required: ["ref", "text"],
    },
    async (args, sessionId, signal) => {
      const { ref, text } = args
      const page = await resolveSessionPage(state, sessionId, args.pageId || undefined)
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.type(page.key, ref, text, {
        ...(args.clear ? { clear: true } : {}),
        ...(args.submit ? { submit: true } : {}),
        ...(await driveOptionsFor(state, sessionId, signal)),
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
        key: {
          type: "string",
          minLength: 1,
          description: "Key name, such as Enter, Tab, Escape, ArrowDown.",
        },
      },
      required: ["key"],
    },
    async (args, sessionId, signal) => {
      const { key: keyName } = args
      const page = await resolveSessionPage(state, sessionId, args.pageId || undefined)
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.press(page.key, keyName, {
        ...(args.ref ? { ref: args.ref } : {}),
        ...(await driveOptionsFor(state, sessionId, signal)),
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
        expression: {
          type: "string",
          minLength: 1,
          description: "JavaScript expression to evaluate.",
        },
      },
      required: ["expression"],
    },
    async (args, sessionId, signal) => {
      const { expression } = args
      const page = await resolveSessionPage(state, sessionId, args.pageId || undefined)
      await ensureSiteAllowed(state, sessionId, page.url, signal)
      const result = await ctx.webPages.evaluate(
        page.key,
        expression,
        await driveOptionsFor(state, sessionId, signal),
      )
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
