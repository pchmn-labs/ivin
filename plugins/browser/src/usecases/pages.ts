import type { WebPageInfo, WebPageNavigationResult } from "@ivin/plugin-api/server"
import { pageIdOfKey, sessionPrefix } from "../rules/site.ts"
import { ensureSiteAllowed } from "./allow-site.ts"
import { driveOptionsFor, type BrowserState } from "./state.ts"

const MAX_REDIRECTS = 10

export const listSessionPages = async (state: BrowserState, sessionId: string) => {
  const pages = await state.ctx.webPages.list(sessionPrefix(sessionId))
  return pages.map((page) => ({
    pageId: pageIdOfKey(sessionId, page.key),
    url: page.url,
    title: page.title,
    sleeping: page.sleeping,
  }))
}

export const resolveSessionPage = async (
  state: BrowserState,
  sessionId: string,
  pageId?: string,
): Promise<WebPageInfo> => {
  const pages = await state.ctx.webPages.list(sessionPrefix(sessionId))
  if (pageId !== undefined && pageId !== "") {
    const match = pages.find(
      (page) => pageIdOfKey(sessionId, page.key) === pageId || page.key === pageId,
    )
    if (match === undefined) {
      throw new Error(`No open page "${pageId}" in this session. Call browser_list_pages first.`)
    }
    return match
  }
  if (pages.length === 1) return pages[0]!
  if (pages.length === 0) {
    throw new Error("No web page is open in this session. Call browser_new_page first.")
  }
  throw new Error("Multiple web pages are open. Pass pageId (call browser_list_pages to see them).")
}

export const followRedirects = async (
  state: BrowserState,
  sessionId: string,
  key: string,
  initial: WebPageNavigationResult,
  signal: AbortSignal,
): Promise<{ readonly url: string; readonly title: string }> => {
  let current = initial
  for (let hop = 0; hop < MAX_REDIRECTS && current.redirectedTo !== undefined; hop += 1) {
    const target = current.redirectedTo
    await ensureSiteAllowed(state, sessionId, target, signal)
    current = await state.ctx.webPages.navigate(
      key,
      target,
      await driveOptionsFor(state, sessionId, signal),
    )
  }
  if (current.redirectedTo !== undefined) {
    throw new Error("Too many redirects across sites.")
  }
  return { url: current.url, title: current.title }
}

export const finishNavigationIfBlocked = async (
  state: BrowserState,
  sessionId: string,
  key: string,
  signal: AbortSignal,
  navigatedTo?: string,
): Promise<{ readonly url: string; readonly title: string } | null> => {
  if (navigatedTo === undefined) return null
  await ensureSiteAllowed(state, sessionId, navigatedTo, signal)
  const nav = await state.ctx.webPages.navigate(
    key,
    navigatedTo,
    await driveOptionsFor(state, sessionId, signal),
  )
  return followRedirects(state, sessionId, key, nav, signal)
}
