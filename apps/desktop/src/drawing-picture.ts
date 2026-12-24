import { DRAWING_MAX_HEIGHT, DRAWING_WIDTH } from "@ivin/contracts/drawing"
import { BrowserWindow, type WebContents } from "electron"
import { cdpScreenshot, send } from "./web-page-driver.ts"

const DEADLINE_MS = 8000
const MAX_WIDTH = 2 * DRAWING_WIDTH

const setSize = (contents: WebContents, width: number, height: number) =>
  send(contents, "Emulation.setDeviceMetricsOverride", {
    width,
    height,
    // The same size on every screen, whatever its density.
    deviceScaleFactor: width > DRAWING_WIDTH ? 1 : 1.5,
    mobile: false,
  })

const contentSize = async (contents: WebContents) => {
  const { cssContentSize } = await send<{ cssContentSize: { width: number; height: number } }>(
    contents,
    "Page.getLayoutMetrics",
  )
  return { width: Math.ceil(cssContentSize.width), height: Math.ceil(cssContentSize.height) }
}

const takePicture = async (webContents: WebContents, page: string) => {
  await webContents.loadURL(
    `data:text/html;charset=utf-8;base64,${Buffer.from(page).toString("base64")}`,
  )
  // Still, and at the end of an animation that brings the content in.
  await send(webContents, "Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  })
  // One pixel high, so a height set from the viewport's does not add to the content's.
  await setSize(webContents, DRAWING_WIDTH, 1)
  const width = Math.min((await contentSize(webContents)).width, MAX_WIDTH)
  await setSize(webContents, width, 1)
  const { height } = await contentSize(webContents)
  if (height <= 1) return null
  await setSize(webContents, width, Math.min(height, DRAWING_MAX_HEIGHT))
  return cdpScreenshot(webContents)
}

// Draws the page in a window never shown; resolves to a PNG in base64, or null when it has no height.
export const takeDrawingPicture = async (page: string): Promise<string | null> => {
  const window = new BrowserWindow({
    show: false,
    width: DRAWING_WIDTH,
    height: DRAWING_WIDTH,
    useContentSize: true,
    webPreferences: { offscreen: true, sandbox: true, javascript: false },
  })
  const { webContents } = window
  webContents.setWindowOpenHandler(() => ({ action: "deny" }))
  webContents.on("will-frame-navigate", (event) => event.preventDefault())
  let timer: NodeJS.Timeout | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`The drawing took more than ${DEADLINE_MS} ms.`)),
      DEADLINE_MS,
    )
  })
  try {
    return await Promise.race([takePicture(webContents, page), deadline])
  } finally {
    clearTimeout(timer)
    if (!window.isDestroyed()) window.destroy()
  }
}
