import { createServer } from "node:http"
import { type Scenario, type Shot, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  const site = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" })
    response.end(
      `<!doctype html><title>Pull request #12</title><body style="font:15px system-ui;margin:32px"><h1>Count the files</h1><p>A page served on localhost, opened in the browser view.</p><a href="/next" target="_blank">A link to a new tab</a></body>`,
    )
  })
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done))
  const { port } = site.address() as { port: number }
  await window.evaluate((url) => void globalThis.open(url), `http://127.0.0.1:${port}/pull/12`)
  await window.getByRole("tab", { name: "Pull request #12" }).waitFor()
  // The page paints in a view of its own, which the window cannot watch.
  await window.waitForTimeout(800)
  // The page is a view of its own over the window, which a capture of the window leaves out; under
  // a menu, the window draws a capture of it in its place.
  await window.getByRole("tab", { name: "Pull request #12" }).click({ button: "right" })
  await window.getByRole("menuitem", { name: "Dialog" }).waitFor()
  await window.locator(".iv-web-page__capture").waitFor()
  await shoot("browser-view-menu")
  await window.getByRole("menuitem", { name: "Close", exact: true }).click()
  site.close()
  await window.getByRole("button", { name: "Browser", exact: true }).click()
  await window.getByRole("textbox", { name: "Address" }).waitFor()
  await shoot("blank-web-page")
}

export const browser: Scenario = { name: "browser", run }
