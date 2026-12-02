import { expect, test } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { chmodSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { launchPackagedApp, makeTempDir } from "./launch-app.ts"
import { startSession } from "./session-helpers.ts"

// Answers `initialize` and reports one error for every file the window asks diagnostics for.
const FAKE_TSGO = `#!/usr/bin/env node
let pending = Buffer.alloc(0)
const send = (message) => {
  const body = Buffer.from(JSON.stringify(message))
  process.stdout.write(Buffer.concat([Buffer.from("Content-Length: " + body.length + "\\r\\n\\r\\n"), body]))
}
const results = {
  initialize: { capabilities: { textDocumentSync: 2, diagnosticProvider: { interFileDependencies: true, workspaceDiagnostics: false } } },
  "textDocument/diagnostic": {
    kind: "full",
    items: [{
      range: { start: { line: 0, character: 6 }, end: { line: 0, character: 9 } },
      severity: 1,
      message: "Type 'string' is not assignable to type 'number'.",
    }],
  },
}
process.stdin.on("data", (chunk) => {
  pending = Buffer.concat([pending, chunk])
  for (;;) {
    const end = pending.indexOf("\\r\\n\\r\\n")
    if (end === -1) return
    const length = Number(/Content-Length: (\\d+)/.exec(pending.subarray(0, end).toString())[1])
    if (pending.length < end + 4 + length) return
    const message = JSON.parse(pending.subarray(end + 4, end + 4 + length).toString())
    pending = pending.subarray(end + 4 + length)
    if (message.id !== undefined) send({ jsonrpc: "2.0", id: message.id, result: results[message.method] ?? null })
  }
})
`

const prepare = (projectDir: string) => {
  execFileSync("git", ["init", "-q"], { cwd: projectDir })
  writeFileSync(join(projectDir, "package.json"), "{}")
  writeFileSync(join(projectDir, "a.ts"), "const n: number = 'x'\n")
  const folder = join(
    projectDir,
    "node_modules",
    "@typescript",
    `native-preview-${process.platform}-${process.arch}`,
  )
  mkdirSync(join(folder, "lib"), { recursive: true })
  writeFileSync(join(folder, "package.json"), JSON.stringify({ version: "7.0.0-fake" }))
  writeFileSync(join(folder, "lib", "tsgo"), FAKE_TSGO)
  chmodSync(join(folder, "lib", "tsgo"), 0o755)
}

test("a TypeScript file of the project underlines the error its tsgo reports in the packaged app", async () => {
  const app = await launchPackagedApp(makeTempDir("user-data"))
  try {
    const window = await startSession(app, prepare)
    await window.keyboard.press("ControlOrMeta+p")
    await window.keyboard.type("a.ts")
    await window.getByRole("option", { name: "a.ts", exact: true }).click()

    await expect(window.locator(".cm-lintRange-error")).toBeVisible({ timeout: 30_000 })
  } finally {
    await app.close()
  }
})

test("a project with no TypeScript installed gets the tsgo that ships with the app, and the file view says so", async () => {
  const app = await launchPackagedApp(makeTempDir("user-data"))
  try {
    const window = await startSession(app, (projectDir) => {
      execFileSync("git", ["init", "-q"], { cwd: projectDir })
      writeFileSync(
        join(projectDir, "package.json"),
        JSON.stringify({ devDependencies: { typescript: "^5.0.0" } }),
      )
      writeFileSync(join(projectDir, "a.ts"), "const n: number = 'x'\n")
    })
    await window.keyboard.press("ControlOrMeta+p")
    await window.keyboard.type("a.ts")
    await window.getByRole("option", { name: "a.ts", exact: true }).click()

    await expect(window.locator(".cm-lintRange-error")).toBeVisible({ timeout: 60_000 })
    await expect(window.locator(".iv-language-notice")).toContainText(
      "no TypeScript found in the project",
    )
  } finally {
    await app.close()
  }
})
