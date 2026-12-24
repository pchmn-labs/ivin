import type { WebContents } from "electron"
import { formatAxTree, type AxNode } from "./ax-tree.ts"
import { cdpKeyOf } from "./cdp-keys.ts"

const attachDebugger = (contents: WebContents) => {
  if (!contents.debugger.isAttached()) contents.debugger.attach("1.3")
}

export const send = <T = Record<string, unknown>>(
  contents: WebContents,
  method: string,
  params?: Record<string, unknown>,
): Promise<T> => {
  attachDebugger(contents)
  return contents.debugger.sendCommand(method, params) as Promise<T>
}

export interface ElementBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

// Called with the element's box in the page's CSS pixels before the input is sent to it.
export type BeforeInput = (box: ElementBox) => Promise<void>

const boxOfQuad = (quad: ReadonlyArray<number>): ElementBox => {
  const xs = [quad[0]!, quad[2]!, quad[4]!, quad[6]!]
  const ys = [quad[1]!, quad[3]!, quad[5]!, quad[7]!]
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

const boxOf = async (contents: WebContents, backendNodeId: number): Promise<ElementBox> => {
  await send(contents, "DOM.scrollIntoViewIfNeeded", { backendNodeId }).catch(() => undefined)
  const quads = await send<{ quads?: ReadonlyArray<ReadonlyArray<number>> }>(
    contents,
    "DOM.getContentQuads",
    { backendNodeId },
  ).catch(() => null)
  const quad = quads?.quads?.[0]
  if (quad !== undefined && quad.length >= 8) return boxOfQuad(quad)
  const box = await send<{ model?: { content?: ReadonlyArray<number> } }>(
    contents,
    "DOM.getBoxModel",
    { backendNodeId },
  )
  const content = box.model?.content
  if (content === undefined || content.length < 8) {
    throw new Error("The element has no visible box on screen.")
  }
  return boxOfQuad(content)
}

// The element's box, once the cue for it has played; null when it has no box to show.
const landOn = async (contents: WebContents, backendNodeId: number, before?: BeforeInput) => {
  const box = await boxOf(contents, backendNodeId).catch(() => null)
  if (box !== null) await before?.(box)
  return box
}

const dispatchKey = async (contents: WebContents, keyName: string) => {
  const key = cdpKeyOf(keyName)
  await send(contents, "Input.dispatchKeyEvent", {
    type: key.text !== undefined ? "keyDown" : "rawKeyDown",
    key: key.key,
    code: key.code,
    windowsVirtualKeyCode: key.windowsVirtualKeyCode,
    ...(key.text !== undefined ? { text: key.text, unmodifiedText: key.text } : {}),
  })
  await send(contents, "Input.dispatchKeyEvent", {
    type: "keyUp",
    key: key.key,
    code: key.code,
    windowsVirtualKeyCode: key.windowsVirtualKeyCode,
  })
}

export const cdpSnapshot = async (contents: WebContents) => {
  await send(contents, "Accessibility.enable")
  const { nodes } = await send<{ nodes: ReadonlyArray<AxNode> }>(
    contents,
    "Accessibility.getFullAXTree",
  )
  return formatAxTree(nodes)
}

export const cdpReadText = async (contents: WebContents): Promise<string> => {
  const { result } = await send<{ result?: { value?: unknown } }>(contents, "Runtime.evaluate", {
    expression:
      "document.body ? document.body.innerText : (document.documentElement ? document.documentElement.innerText : '')",
    returnByValue: true,
  })
  return typeof result?.value === "string" ? result.value : ""
}

const CAPTURE_RESEND_MS = 300
const CAPTURE_TIMEOUT_MS = 10_000

// Chromium leaves a capture unanswered when the page has no new frame to draw; the next one gets through.
export const cdpScreenshot = (contents: WebContents): Promise<string> =>
  new Promise((resolve, reject) => {
    const settle = (finish: () => void) => {
      clearInterval(resend)
      clearTimeout(timeout)
      finish()
    }
    const capture = () => {
      if (contents.isDestroyed()) return settle(() => reject(new Error("Page was closed.")))
      send<{ data: string }>(contents, "Page.captureScreenshot", { format: "png" }).then(
        ({ data }) => settle(() => resolve(data)),
        (error: unknown) =>
          settle(() => reject(error instanceof Error ? error : new Error(String(error)))),
      )
    }
    const resend = setInterval(capture, CAPTURE_RESEND_MS)
    const timeout = setTimeout(
      () => settle(() => reject(new Error("The page could not be captured."))),
      CAPTURE_TIMEOUT_MS,
    )
    capture()
  })

export const cdpClick = async (
  contents: WebContents,
  backendNodeId: number,
  before?: BeforeInput,
) => {
  const cued = await boxOf(contents, backendNodeId)
  await before?.(cued)
  // The page can move the element while the cue plays.
  const box =
    before === undefined
      ? cued
      : await boxOf(contents, backendNodeId).catch(() => {
          throw new Error("The element left the page before the click. Take a new snapshot.")
        })
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await send(contents, "Input.dispatchMouseEvent", { type: "mouseMoved", x, y })
  await send(contents, "Input.dispatchMouseEvent", {
    type: "mousePressed",
    x,
    y,
    button: "left",
    clickCount: 1,
  })
  await send(contents, "Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x,
    y,
    button: "left",
    clickCount: 1,
  })
}

export const cdpType = async (
  contents: WebContents,
  backendNodeId: number,
  text: string,
  options: { readonly clear?: boolean; readonly submit?: boolean },
  before?: BeforeInput,
) => {
  await landOn(contents, backendNodeId, before)
  await send(contents, "DOM.focus", { backendNodeId }).catch(async () => {
    await cdpClick(contents, backendNodeId)
  })
  if (options.clear) {
    const resolved = await send<{ object?: { objectId?: string } }>(contents, "DOM.resolveNode", {
      backendNodeId,
    }).catch(() => null)
    const objectId = resolved?.object?.objectId
    if (objectId !== undefined) {
      await send(contents, "Runtime.callFunctionOn", {
        objectId,
        functionDeclaration: `function() {
          if ("value" in this) {
            this.value = "";
            this.dispatchEvent(new Event("input", { bubbles: true }));
          } else if (this.isContentEditable) {
            this.textContent = "";
          }
        }`,
      }).catch(() => undefined)
    }
  }
  if (text !== "") await send(contents, "Input.insertText", { text })
  if (options.submit) await dispatchKey(contents, "Enter")
}

export const cdpPress = async (
  contents: WebContents,
  keyName: string,
  backendNodeId?: number,
  before?: BeforeInput,
) => {
  if (backendNodeId !== undefined) {
    await landOn(contents, backendNodeId, before)
    await send(contents, "DOM.focus", { backendNodeId }).catch(() => undefined)
  }
  await dispatchKey(contents, keyName)
}

export const cdpEvaluate = async (contents: WebContents, expression: string): Promise<unknown> => {
  const response = await send<{
    result?: { value?: unknown; description?: string; type?: string }
    exceptionDetails?: { text?: string; exception?: { description?: string } }
  }>(contents, "Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (response.exceptionDetails !== undefined) {
    const detail =
      response.exceptionDetails.exception?.description ??
      response.exceptionDetails.text ??
      "Evaluation failed."
    throw new Error(detail)
  }
  return response.result?.value ?? null
}
