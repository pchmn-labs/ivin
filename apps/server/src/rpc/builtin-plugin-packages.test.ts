import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { builtinPackages } from "../modules/plugin/rules/builtin-packages.ts"
import { readManifest } from "../modules/plugin/rules/manifest.ts"
import { styleProblems } from "../modules/plugin/rules/plugin-style.ts"

const pluginsFolder = join(import.meta.dirname, "../../../../plugins")

test("every built-in plugin's package.json is listed and holds a valid manifest", () => {
  const ids = builtinPackages.map((text) => {
    const reading = readManifest(text)
    expect(reading.kind).toBe("valid")
    return reading.kind === "valid" ? reading.manifest.id : ""
  })
  const folders = readdirSync(pluginsFolder, { withFileTypes: true }).filter((e) => e.isDirectory())
  expect(ids.toSorted()).toEqual(folders.map((folder) => folder.name).toSorted())
})

test("every built-in plugin's stylesheet passes ivin plugin check", () => {
  for (const text of builtinPackages) {
    const reading = readManifest(text)
    if (reading.kind !== "valid" || reading.manifest.style === null) continue
    const { id, style } = reading.manifest
    expect(styleProblems(style, readFileSync(join(pluginsFolder, id, style), "utf8"))).toEqual([])
  }
})
