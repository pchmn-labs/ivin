// PROTOTYPE for #925, throwaway.
import { createServer } from "node:http"
import { type Scenario, type Shot, openProject } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  const site = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" })
    response.end(`<!doctype html><title>Northwind Mail</title><body>Inbox</body>`)
  })
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done))
  const { port } = site.address() as { port: number }
  await window.evaluate((url) => void globalThis.open(url), `http://127.0.0.1:${port}/inbox`)
  await window.getByRole("tab", { name: /Northwind Mail/ }).waitFor()
  for (const variant of ["A", "B", "C", "D"]) {
    await window.evaluate(
      (v) => localStorage.setItem("ivin-prototype-925-tab", JSON.stringify({ variant: v, simulate: true })),
      variant,
    )
    await window.reload()
    await window.locator(".proto-tm-switcher").first().waitFor()
    await window.addStyleTag({ content: ".proto-tm-ring::before,.proto-tm-dot::after{animation:none!important}" })
    await window.waitForTimeout(800)
    await shoot(variant)
  }
  site.close()
}

export const tabMarkPrototype: Scenario = { name: "tab-mark-prototype", run }
