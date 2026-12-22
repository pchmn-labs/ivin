import { existsSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import { chromium } from "playwright"
import { reducedCopy, runSeveral } from "../../../tools/capture/capture.ts"
import { errorsOf, openFrame, servePrototype } from "./prototype-page.ts"

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    v: { type: "string", multiple: true },
    case: { type: "string", multiple: true },
    theme: { type: "string", default: "light" },
    width: { type: "string", default: "1200" },
  },
})
const root = fileURLToPath(new URL(`../${positionals[0] ?? ""}`, import.meta.url))
if (positionals.length !== 1 || !existsSync(join(root, "frame.html"))) {
  console.error(
    "Usage: shot prototype-<slug> [--v <number>]... [--case <id>]... [--theme light|dark] [--width <px>]",
  )
  process.exit(2)
}

const outDir = join(root, "shots")

const { url, close } = await servePrototype(root)
const browser = await chromium.launch()
// One context, so every page after the first finds the app's modules in the cache.
const context = await browser.newContext({
  viewport: { width: Number(values.width), height: 800 },
  deviceScaleFactor: 2,
})
let failed = false
const report = (name: string, errors: ReadonlyArray<string>) => {
  for (const error of new Set(errors)) {
    failed = true
    console.error(`✗ ${name}: ${error}`)
  }
}

try {
  const page = await context.newPage()
  const errors = errorsOf(page)
  await page.goto(url)
  await page
    .locator(".proto-picker[data-ready]")
    .waitFor({ timeout: 15_000 })
    .catch((error: unknown) => errors.push(String(error)))
  const variants = await page.locator(".proto-picker-item:not(.proto-picker-replay)").count()
  const cases = await page
    .locator('[name="case"] option')
    .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))
  report("page", errors)
  await page.close()

  const shots = Array.from({ length: variants }, (_, i) => String(i + 1))
    .filter((v) => values.v?.includes(v) ?? true)
    .flatMap((v) =>
      cases.filter((id) => values.case?.includes(id) ?? true).map((id) => ({ v, case: id })),
    )
  if (variants > 0 && shots.length === 0)
    report("shot", [`No such variant or case. The cases: ${cases.join(" ")}`])
  const written: string[] = []
  await runSeveral(shots, async (shot) => {
    const name = `${shot.v}-${shot.case}-${values.theme}-${values.width}`
    const tab = await context.newPage()
    const tabErrors = errorsOf(tab)
    try {
      await openFrame(
        tab,
        `${url}frame.html?${new URLSearchParams({ ...shot, theme: values.theme })}`,
      )
    } catch (error) {
      report(name, [String(error)])
    }
    const path = join(outDir, `${name}.png`)
    await tab.screenshot({ path })
    written.push(path)
    report(name, tabErrors)
    await tab.close()
  })
  for (const path of written.toSorted()) console.log(relative(process.cwd(), reducedCopy(path)))
} finally {
  await browser.close()
  await close()
}
if (failed) process.exitCode = 1
