import type { PicturePage } from "@ivin/diagram/page"
import { BrowserWindow } from "electron"
import { cdpScreenshot, send } from "./web-page-driver.ts"

const SCALE = 1.5

// Draws the page in a window never shown; resolves to a PNG in base64.
export const takeDiagramPicture = async ({ html, width, height }: PicturePage): Promise<string> => {
  const window = new BrowserWindow({
    show: false,
    width,
    height,
    useContentSize: true,
    webPreferences: { offscreen: true, sandbox: true, javascript: false },
  })
  const { webContents } = window
  try {
    await webContents.loadURL(
      `data:text/html;charset=utf-8;base64,${Buffer.from(html).toString("base64")}`,
    )
    // The same size on every screen, whatever its density.
    await send(webContents, "Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: SCALE,
      mobile: false,
    })
    return await cdpScreenshot(webContents)
  } finally {
    if (!window.isDestroyed()) window.destroy()
  }
}
