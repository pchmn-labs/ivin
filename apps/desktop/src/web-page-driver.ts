import type { WebContents } from "electron"
import { formatAxTree, type AxNode } from "./ax-tree.ts"
import { cdpKeyOf } from "./cdp-keys.ts"

const attachDebugger = (contents: WebContents) => {
  if (!contents.debugger.isAttached()) contents.debugger.attach("1.3")
}

const send = <T = Record<string, unknown>>(
  contents: WebContents,
  method: string,
  params?: Record<string, unknown>,
): Promise<T> => {
  attachDebugger(contents)
  return contents.debugger.sendCommand(method, params) as Promise<T>
}

const centerOf = async (contents: WebContents, backendNodeId: number) => {
  await send(contents, "DOM.scrollIntoViewIfNeeded", { backendNodeId }).catch(() => undefined)
  const quads = await send<{ quads?: ReadonlyArray<ReadonlyArray<number>> }>(
    contents,
    "DOM.getContentQuads",
    { backendNodeId },
  ).catch(() => null)
  const quad = quads?.quads?.[0]
  if (quad !== undefined && quad.length >= 8) {
    return {
      x: (quad[0]! + quad[2]! + quad[4]! + quad[6]!) / 4,
      y: (quad[1]! + quad[3]! + quad[5]! + quad[7]!) / 4,
    }
  }
  const box = await send<{ model?: { content?: ReadonlyArray<number> } }>(
    contents,
    "DOM.getBoxModel",
    { backendNodeId },
  )
  const content = box.model?.content
  if (content === undefined || content.length < 8) {
    throw new Error("The element has no visible box on screen.")
  }
  return {
    x: (content[0]! + content[2]! + content[4]! + content[6]!) / 4,
    y: (content[1]! + content[3]! + content[5]! + content[7]!) / 4,
  }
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

export const cdpScreenshot = async (contents: WebContents): Promise<string> => {
  const { data } = await send<{ data: string }>(contents, "Page.captureScreenshot", {
    format: "png",
  })
  return data
}

export const cdpClick = async (contents: WebContents, backendNodeId: number) => {
  const { x, y } = await centerOf(contents, backendNodeId)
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
) => {
  await send(contents, "DOM.scrollIntoViewIfNeeded", { backendNodeId }).catch(() => undefined)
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

export const cdpPress = async (contents: WebContents, keyName: string, backendNodeId?: number) => {
  if (backendNodeId !== undefined) {
    await send(contents, "DOM.scrollIntoViewIfNeeded", { backendNodeId }).catch(() => undefined)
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
