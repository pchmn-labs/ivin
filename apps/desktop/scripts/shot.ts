import { _electron as electron, type Locator } from "@playwright/test"
import { execFileSync } from "node:child_process"
import {
  appendFileSync,
  chmodSync,
  copyFileSync,
  mkdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:http"
import { basename, dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { makeTempDir } from "../e2e/launch-app.ts"
import { descendantsOf } from "../e2e/processes.ts"
import { sendMessage } from "../e2e/session-helpers.ts"

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..")
const outDir = join(desktopDir, "shots")

rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

const fakeGh = makeTempDir("gh")
copyFileSync(join(desktopDir, "scripts/fake-gh-references.cjs"), join(fakeGh, "gh"))
chmodSync(join(fakeGh, "gh"), 0o755)

const app = await electron.launch({
  args: [join(desktopDir, "dist/main.js"), `--user-data-dir=${makeTempDir("user-data")}`],
  env: {
    ...process.env,
    IVIN_BACKGROUND: "1",
    IVIN_HARNESS: "scripted-shot",
    PATH: `${fakeGh}:${process.env.PATH ?? ""}`,
  },
})

// A repository with a linked worktree, a second branch and an origin, so the working folder menu
// and the branch picker have something to list.
const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: "ivin",
  GIT_AUTHOR_EMAIL: "ivin@example.com",
  GIT_COMMITTER_NAME: "ivin",
  GIT_COMMITTER_EMAIL: "ivin@example.com",
}
let repo = ""
const makeRepo = (dir: string) => {
  repo = dir
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, env: gitEnv })
  git("init", "--quiet", "-b", "main")
  writeFileSync(join(dir, "README.md"), "hello")
  writeFileSync(join(dir, ".gitignore"), "dist/\nnode_modules/\n")
  for (const file of [
    "src/orders/list.tsx",
    "src/orders/total.ts",
    "src/orders/total.test.ts",
    "src/main.ts",
    "dist/out.js",
    "package.json",
    "tsconfig.json",
  ]) {
    mkdirSync(join(dir, dirname(file)), { recursive: true })
    writeFileSync(join(dir, file), "")
  }
  writeFileSync(
    join(dir, "src/orders/total.ts"),
    `import type { Order } from "./order.ts"

// Cents, so a sum of prices never drifts.
export const total = (orders: ReadonlyArray<Order>): number =>
  orders.reduce((sum, order) => sum + order.priceCents * order.quantity, 0)

export const formatTotal = (cents: number, currency = "EUR") =>
  new Intl.NumberFormat("en", { style: "currency", currency }).format(cents / 100)
`,
  )
  mkdirSync(join(dir, ".ivin/plugins/pr-checks/src"), { recursive: true })
  writeFileSync(
    join(dir, ".ivin/plugins/pr-checks/package.json"),
    JSON.stringify({
      name: "ivin-plugin-pr-checks",
      version: "0.1.0",
      private: true,
      type: "module",
      ivin: {
        id: "pr-checks",
        name: "pr-checks",
        ui: "src/ui.tsx",
        server: "src/server.ts",
        permissions: { exec: ["gh"], fetch: ["api.github.com"] },
      },
    }),
  )
  writeFileSync(
    join(dir, ".ivin/plugins/pr-checks/src/ui.tsx"),
    `import { defineUi } from "@ivin/plugin-api/ui"
export const activate = defineUi((ctx) => {
  ctx.transcriptActions.add({ on: "selection", title: "Quote", icon: "quote", run: () => {} })
  ctx.transcriptActions.add({ on: "message", title: "Quote", icon: "quote", run: () => {} })
})
`,
  )
  writeFileSync(
    join(dir, ".ivin/plugins/pr-checks/src/server.ts"),
    `import { defineServer } from "@ivin/plugin-api/server"
const url = "https://github.com/o/r/pull/12"
export const activate = defineServer((ctx) => {
  ctx.sessions.onChanged(async (session) => {
    if (!session.title.startsWith("How many files are there?")) return
    const target = { _tag: "session", sessionId: session.id } as const
    if ((await ctx.annotations.list(target, "pr")).length > 0) return
    await ctx.annotations.add(target, {
      kind: "pr",
      data: {
        url,
        relation: "created",
        title: "Count the files",
        state: "open",
        checks: "passing",
        merge: "ready",
        closes: ["https://github.com/o/r/issues/7", "https://github.com/o/r/issues/8"],
        mentions: ["https://github.com/o/r/issues/9"],
      },
    })
    for (const [number, title, role] of [[7, "Files are not counted", "subject"], [9, "Count hidden files too", "related"]] as const) {
      await ctx.annotations.add(target, {
        kind: "issue",
        data: { url: \`https://github.com/o/r/issues/\${number}\`, relation: "referenced", role, title, state: "open" },
      })
    }
  })
})
`,
  )
  git("add", ".")
  git("commit", "--quiet", "-m", "first")
  git("worktree", "add", "--quiet", "-b", "docs/adr", join(dir, ".worktrees", "docs-adr"))
  git("branch", "fix/typo")
  git("init", "--quiet", "--bare", `${dir}.origin.git`)
  git("remote", "add", "origin", `${dir}.origin.git`)
  git("branch", "feat/remote")
  git("push", "--quiet", "origin", "main", "feat/remote")
  git("remote", "set-head", "origin", "main")
  git("branch", "-D", "--quiet", "feat/remote")
  installFakeTsgo(dir)
}

// Answers `initialize`, completion with its resolve, and signature help, so the editor's popups can be captured.
const FAKE_TSGO = `#!/usr/bin/env node
let pending = Buffer.alloc(0)
const send = (message) => {
  const body = Buffer.from(JSON.stringify(message))
  process.stdout.write(Buffer.concat([Buffer.from("Content-Length: " + body.length + "\\r\\n\\r\\n"), body]))
}
const item = (label, kind, sortText, module) => ({ label, kind, sortText, ...(module && { labelDetails: { description: module } }) })
const items = [
  item("useLines", 6, "11"),
  item("useLanguageServer", 3, "16", "../hooks/use-language-server.ts"),
  item("useLayoutEffect", 3, "16", "react"),
  item("useLanguageNotice", 3, "16", "../rules/notice.ts"),
  item("UseLocationOptions", 8, "16", "@tanstack/react-router"),
]
const details = {
  useLines: "const useLines: number",
  useLanguageServer: "function useLanguageServer(file: FileRef, options?: ServerOptions): LanguageServerState",
  useLayoutEffect: "function useLayoutEffect(effect: EffectCallback, deps?: DependencyList): void",
  useLanguageNotice: "function useLanguageNotice(state: LanguageServerState): Notice | undefined",
  UseLocationOptions: "interface UseLocationOptions",
}
const docs = {
  useLines: "Number of lines the editor shows.",
  useLanguageServer: "Starts or joins the tsgo process of the file's repository.",
  useLayoutEffect: "Same as useEffect, but fires synchronously after every DOM change.",
  useLanguageNotice: "The line the status bar shows when the help is not the project's own.",
  UseLocationOptions: "Options of the router's location hook.",
}
const results = {
  initialize: { capabilities: { textDocumentSync: 2, completionProvider: { resolveProvider: true, triggerCharacters: [".", " "] }, signatureHelpProvider: { triggerCharacters: ["(", ","] } } },
  "textDocument/completion": { isIncomplete: false, items },
  "textDocument/signatureHelp": {
    signatures: [
      { label: "useLanguageServer(file: FileRef, options?: ServerOptions): LanguageServerState", parameters: [{ label: [18, 31] }, { label: [33, 56] }] },
      { label: "useLanguageServer(path: string, root: string): LanguageServerState", parameters: [{ label: [18, 31] }, { label: [33, 45] }] },
    ],
    activeSignature: 0,
    activeParameter: 1,
  },
}
const resolve = (params) => ({ ...params, detail: details[params.label], documentation: docs[params.label] })
process.stdin.on("data", (chunk) => {
  pending = Buffer.concat([pending, chunk])
  for (;;) {
    const end = pending.indexOf("\\r\\n\\r\\n")
    if (end === -1) return
    const length = Number(/Content-Length: (\\d+)/.exec(pending.subarray(0, end).toString())[1])
    if (pending.length < end + 4 + length) return
    const message = JSON.parse(pending.subarray(end + 4, end + 4 + length).toString())
    pending = pending.subarray(end + 4 + length)
    if (message.id === undefined) continue
    const result = message.method === "completionItem/resolve" ? resolve(message.params) : results[message.method]
    send({ jsonrpc: "2.0", id: message.id, result: result ?? null })
  }
})
`

const installFakeTsgo = (dir: string) => {
  const folder = join(
    dir,
    "node_modules",
    "@typescript",
    `native-preview-${process.platform}-${process.arch}`,
  )
  mkdirSync(join(folder, "lib"), { recursive: true })
  writeFileSync(join(folder, "package.json"), JSON.stringify({ version: "7.0.0-fake" }))
  writeFileSync(join(folder, "lib", "tsgo"), FAKE_TSGO)
  chmodSync(join(folder, "lib", "tsgo"), 0o755)
}

const written: string[] = []
try {
  const projectDir = join(makeTempDir("projects"), "my-project")
  mkdirSync(projectDir)
  makeRepo(projectDir)
  const window = await app.firstWindow()
  const shoot = async (name: string) => {
    const path = join(outDir, `${String(written.length + 1).padStart(2, "0")}-${name}.png`)
    await window.screenshot({ path })
    written.push(path)
  }
  await window.getByRole("heading", { name: "Your agent" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("onboarding-agent")
  const continueButton = window.getByRole("button", { name: "Continue", exact: true })
  await continueButton.click()
  await window.getByRole("heading", { name: "GitHub" }).waitFor()
  await continueButton.click()
  await window.getByRole("heading", { name: "How you work" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("onboarding-settings")
  await window.getByRole("button", { name: "Skip setup" }).click()
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
  }, projectDir)
  await window.getByRole("button", { name: "Open folder…" }).click()
  await window.getByRole("dialog").getByRole("button", { name: "Trust and open" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("trust-project")
  await window.getByRole("dialog").getByRole("button", { name: "Trust and open" }).click()
  await window.getByTestId("project-name").getByText("my-project").waitFor()
  await window.getByText("No session open", { exact: true }).waitFor()
  await shoot("no-session-open")
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()

  // The virtual list draws only the rows near the view, so a row above it is reached by scrolling.
  const scrollUpTo = async (target: Locator) => {
    const transcript = window.getByTestId("transcript")
    await transcript.hover()
    const inView = async () => {
      const [box, view] = await Promise.all([
        target.boundingBox({ timeout: 100 }).catch(() => null),
        transcript.boundingBox(),
      ])
      return (
        box !== null &&
        view !== null &&
        box.y >= view.y &&
        box.y + box.height <= view.y + view.height
      )
    }
    for (let wheel = 0; !(await inView()); wheel++) {
      if (wheel === 50) throw new Error("The transcript never scrolled up to its target")
      await window.mouse.wheel(0, -200)
    }
  }

  await shoot("new-session")
  await window.getByRole("button", { name: "Review" }).click()
  await window.getByText("Files").first().waitFor()
  await shoot("project-plugin-sheet")
  await window.getByRole("button", { name: "Trust this version" }).click()
  await window.getByRole("button", { name: "Trust this version" }).waitFor({ state: "detached" })
  await window.getByRole("tab", { name: /^Changes/ }).click()
  await window.getByText(/^No changes since/).waitFor()
  await shoot("no-changes")
  const changedFiles = Array.from({ length: 14 }, (_, i) => join(projectDir, `change-${i}.txt`))
  for (const file of changedFiles) writeFileSync(file, "changed\n")
  await window.getByRole("tab", { name: /^Changes\s*14$/ }).waitFor()
  await shoot("changes-count")
  for (const file of changedFiles) rmSync(file)
  await window.getByRole("tab", { name: /^Changes$/ }).waitFor()
  await window.getByRole("tab", { name: /^Sessions/ }).click()
  // Only a packaged build checks for updates, so main sends the window the states it would.
  const sendUpdateState = (state: object) =>
    app.evaluate(({ BrowserWindow }, update) => {
      for (const win of BrowserWindow.getAllWindows())
        win.webContents.send("ivin:update:state", update)
    }, state)
  const release = {
    current: "0.3.2",
    version: "0.4.0",
    notes:
      "### Features\n\n- show a session whose agent runs background tasks as in background\n- resize the files card and show file icons in its tabs\n\n### Fixes\n\n- keep a running step's calls where the user wheeled up",
    url: "https://github.com/pchmn-labs/ivin/releases/tag/v0.4.0",
  }
  await sendUpdateState({ kind: "ready", ...release })
  const updateNotification = window.locator(".iv-notification", {
    hasText: "ivin 0.4.0 is ready to install.",
  })
  await updateNotification.waitFor()
  await window.waitForTimeout(300)
  await shoot("update-ready-notification")
  await window.evaluate(() => document.documentElement.setAttribute("data-surface", "relief"))
  await window.waitForTimeout(300)
  await shoot("update-ready-notification-relief")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await window.waitForTimeout(300)
  await shoot("update-ready-notification-relief-dark")
  await window.evaluate(() => {
    document.documentElement.removeAttribute("data-theme")
    document.documentElement.setAttribute("data-surface", "flat")
  })
  // It stays until closed, and would cover the captures that follow.
  await updateNotification.locator("[aria-label=Close]").click()
  await updateNotification.waitFor({ state: "detached" })
  await window.getByRole("button", { name: "Restart to update" }).hover()
  await window.getByText("ivin 0.4.0 is ready. Restart to update.").waitFor()
  await window.waitForTimeout(300)
  await shoot("update-ready")
  await sendUpdateState({ kind: "failed", current: "0.3.2", reason: "notWritable" })
  await window.getByRole("button", { name: "Update failed" }).hover()
  await window.getByText(/Move ivin to a folder you can write to/).waitFor()
  await window.waitForTimeout(300)
  await shoot("update-failed")
  await sendUpdateState({ kind: "idle", current: "0.3.2" })
  await window.getByTestId("branch-picker").click()
  await window.getByTestId("branch-row").filter({ hasText: "feat/remote" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("branch-picker")
  await window.keyboard.press("Escape")
  await window.getByTestId("branch-row").first().waitFor({ state: "detached" })
  await window.getByTestId("working-folder-picker").click()
  await window.getByRole("option", { name: "New worktree" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("working-folder-menu")
  await window.getByRole("option", { name: "New worktree" }).click()
  await window.getByText(/^New branch from/).waitFor()
  await shoot("new-worktree")
  const box = window.getByRole("textbox", { name: "Message" })
  await box.click()
  await window.keyboard.type("/rev")
  await window.getByTestId("completion-sheet").getByRole("option").first().waitFor()
  await window.waitForTimeout(300)
  await shoot("command-menu")
  await window.keyboard.press("Escape")
  await window.keyboard.press("Meta+A")
  await window.keyboard.press("Backspace")
  await window.keyboard.type("Same crash as #")
  const sheet = window.getByTestId("completion-sheet")
  await sheet.getByRole("option").first().waitFor()
  await sheet.getByRole("button", { name: /^Closed/ }).click()
  await sheet.getByRole("option", { name: /^#33/ }).waitFor()
  await window.waitForTimeout(300)
  await shoot("reference-menu")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await window.waitForTimeout(300)
  await shoot("reference-menu-dark")
  await window.evaluate(() => document.documentElement.removeAttribute("data-theme"))
  await sheet.getByRole("button", { name: /^Closed/ }).click()
  await window.keyboard.press("Escape")
  await window.keyboard.press("Meta+A")
  await window.keyboard.press("Backspace")
  // A pasted screenshot: a terminal with a failing test, drawn in the window.
  await window.keyboard.type("How many files are there? The tests fail here: ")
  const pasteScreenshot = () =>
    box.evaluate(
      (field) =>
        new Promise<void>((resolve) => {
          const canvas = document.createElement("canvas")
          canvas.width = 960
          canvas.height = 540
          const g = canvas.getContext("2d")!
          g.fillStyle = "#14181b"
          g.fillRect(0, 0, 960, 540)
          g.font = "20px Menlo, monospace"
          const lines: Array<[string, string]> = [
            ["#9aa5ad", "$ pnpm test src/orders"],
            ["#61c554", "✓ src/orders/total.test.ts (6)"],
            ["#e5533b", "✗ src/orders/list.test.ts > lists an empty page"],
            ["#e5533b", "  TypeError: Cannot read properties of undefined (reading 'map')"],
            ["#7d8a93", "    at OrderList (src/orders/list.tsx:18:22)"],
          ]
          lines.forEach(([colour, text], i) => {
            g.fillStyle = colour
            g.fillText(text, 32, 60 + i * 40)
          })
          canvas.toBlob((blob) => {
            const data = new DataTransfer()
            data.items.add(new File([blob!], "Screenshot.png", { type: "image/png" }))
            field.dispatchEvent(
              new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
            )
            resolve()
          })
        }),
    )
  await pasteScreenshot()
  await window.getByTestId("draft-images").waitFor()
  await window.keyboard.type("can you check?")
  const notes = join(makeTempDir("attach"), "release-notes.md")
  writeFileSync(notes, "# 2.4\n\n- Orders list\n")
  const [chooser] = await Promise.all([
    window.waitForEvent("filechooser"),
    window.getByRole("button", { name: "Attach files", exact: true }).click(),
  ])
  await chooser.setFiles(notes)
  await window.getByTestId("draft-files").waitFor()
  await window.waitForTimeout(300)
  await shoot("composer-image")
  await window.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(new File([""], "trace.png", { type: "image/png" }))
    data.items.add(new File([""], "server.log", { type: "text/plain" }))
    const panel = document.querySelector(".iv-session-view")!
    panel.dispatchEvent(new DragEvent("dragenter", { dataTransfer: data, bubbles: true }))
  })
  await window.getByText("Drop to attach 1 image and 1 file").waitFor()
  await window.waitForTimeout(250)
  await shoot("composer-file-drag")
  await window.evaluate(() => {
    const panel = document.querySelector(".iv-session-view")!
    panel.dispatchEvent(new DragEvent("dragleave", { bubbles: true }))
  })
  await box.press("Enter")
  await window.getByRole("button", { name: "View image #1" }).first().waitFor()
  await window
    .getByTestId("composer-status")
    .getByText(/tokens|\$/)
    .first()
    .waitFor()
  await shoot("message-image")
  const folderLine = window.getByText("Started in a new worktree on")
  await folderLine.click()
  await window
    .getByTestId("working-folder")
    .getByText(/\.worktrees\//)
    .waitFor()
  await window.waitForTimeout(300)
  await shoot("working-folder-unfolded")
  await folderLine.click()
  await window.getByRole("button", { name: "View image #1" }).first().click()
  await window.getByRole("dialog").waitFor()
  await window.waitForTimeout(300)
  await shoot("image-viewer")
  await window.keyboard.press("Escape")
  await window.getByRole("dialog").waitFor({ state: "detached" })
  await window.keyboard.press(process.platform === "darwin" ? "Meta+Comma" : "Control+Comma")
  const settingsSections = window.getByRole("navigation", { name: "Settings sections" })
  await settingsSections.getByRole("button", { name: "Storage" }).click()
  await window.getByText("1 image and 1 file", { exact: true }).waitFor()
  await window.waitForTimeout(300)
  await shoot("settings-images")
  await window.getByRole("button", { name: "Delete all…" }).click()
  await window.getByRole("dialog").waitFor()
  await window.waitForTimeout(300)
  await shoot("settings-images-confirm")
  await window.getByRole("button", { name: "Delete all images" }).click()
  await window.getByText("No image is stored.").waitFor()
  await settingsSections.getByRole("button", { name: "Keybindings" }).click()
  const sidebarRow = window
    .getByRole("listitem")
    .filter({ has: window.getByText("Toggle sidebar", { exact: true }) })
  await sidebarRow.waitFor()
  await window.waitForTimeout(300)
  await shoot("settings-keybindings")
  const recordMod = process.platform === "darwin" ? "Meta" : "Control"
  await sidebarRow.getByRole("button", { name: "Add a key" }).click()
  await window.keyboard.down(recordMod)
  await window.keyboard.down("Shift")
  await window.waitForTimeout(300)
  await shoot("settings-keybindings-held")
  await window.keyboard.up("Shift")
  await window.keyboard.press("t")
  await window.keyboard.up(recordMod)
  await sidebarRow.getByRole("button", { name: "Replace" }).waitFor()
  await sidebarRow.hover()
  await window.waitForTimeout(300)
  await shoot("settings-keybindings-conflict")
  await sidebarRow.getByRole("button", { name: "Cancel" }).click()
  await settingsSections.getByRole("button", { name: "Browser" }).click()
  const addRule = async (pattern: string) => {
    await window.getByRole("button", { name: /^Add a rule/ }).click()
    await window.keyboard.type(pattern)
    await window.keyboard.press("Enter")
    await window.getByRole("button", { name: "Done" }).waitFor({ state: "detached" })
  }
  await addRule("^https://(www\\.)?figma\\.com/")
  await addRule("^https://(.*\\.)?zoom\\.us/(j|wc/")
  await addRule("^https://github\\.com/acme/")
  await window
    .getByRole("textbox", { name: "Try an address" })
    .fill("https://github.com/acme/api/pull/12")
  await window.getByRole("button", { name: /^Edit rule 1/ }).hover()
  await window.waitForTimeout(300)
  await shoot("settings-link-rules")
  await window.getByRole("button", { name: /^Edit rule 2/ }).click()
  await window.waitForTimeout(300)
  await shoot("settings-link-rules-edit")
  await window.keyboard.press("Escape")
  // The settings file outlives the run: leave it without rules.
  for (let left = 3; left > 0; left--) {
    await window.getByRole("button", { name: "Remove rule 1" }).click()
  }
  await window.getByText("No rules yet.").waitFor()
  // The later "settings" capture expects the page to open on its first section.
  await settingsSections.getByRole("button", { name: "Sessions", exact: true }).click()
  await window.getByRole("button", { name: "Back to sessions" }).click()
  await window.getByRole("button", { name: "Image #1, deleted" }).first().waitFor()
  await window.waitForTimeout(300)
  await shoot("message-image-deleted")
  await window
    .getByTestId("composer-status")
    .getByText(/tokens|\$/)
    .first()
    .waitFor()
  await shoot("answer")
  await window.getByTestId("run-options").click()
  await window.getByRole("listbox", { name: "Permissions" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("run-options-menu")
  await window.keyboard.press("Escape")
  await window.getByRole("listbox", { name: "Permissions" }).waitFor({ state: "detached" })
  const modKey = process.platform === "darwin" ? "Meta" : "Control"
  await window.getByRole("textbox", { name: "Message" }).click()
  await window.keyboard.press(`${modKey}+Shift+P`)
  const palette = window.getByRole("combobox", { name: "Search sessions and commands" })
  await palette.waitFor()
  await window.waitForTimeout(300)
  await shoot("command-palette")
  await window.keyboard.type("model")
  await window.waitForTimeout(200)
  await shoot("command-palette-search")
  await window.keyboard.press("Enter")
  await window.getByRole("img", { name: "Current" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("command-palette-choices")
  await window.keyboard.press("Escape")
  await window.keyboard.press("Escape")
  await palette.waitFor({ state: "detached" })
  await window.keyboard.press(`${modKey}+K`)
  const goToSession = window.getByRole("combobox", { name: "Search sessions and commands" })
  await goToSession.waitFor()
  await window.waitForTimeout(300)
  await shoot("go-to-session")
  await window.keyboard.press("Escape")
  await goToSession.waitFor({ state: "detached" })
  mkdirSync("/tmp/ivin-shot", { recursive: true })
  copyFileSync(
    written.find((path) => path.endsWith("-trust-project.png"))!,
    "/tmp/ivin-shot/empty-orders.png",
  )
  await sendMessage(
    window,
    "The order list crashes on an empty page (#49), can you fix it? https://github.com/acme/checkout-kit/pull/12 did it for their lists.",
  )
  await window
    .getByTestId("transcript")
    .getByText("pnpm test src/orders", { exact: false })
    .last()
    .waitFor()
  // The answer is taller than the view, so the transcript follows its end, past the turn's label.
  await scrollUpTo(window.getByText(/^Worked for/).last())
  await window.waitForTimeout(300)
  await shoot("turn-folded")
  // A focused composer draws its focus border, not its relief edge.
  await window.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    document.documentElement.setAttribute("data-surface", "relief")
  })
  await window.waitForTimeout(300)
  await shoot("relief")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await window.waitForTimeout(300)
  await shoot("relief-dark")
  await window.evaluate(() => {
    document.documentElement.removeAttribute("data-theme")
    document.documentElement.setAttribute("data-surface", "flat")
  })
  await window
    .getByRole("listbox", { name: "Jump to a message" })
    .getByRole("option")
    .first()
    .hover()
  await window.getByTestId("message-card").waitFor()
  await window.waitForTimeout(300)
  await shoot("message-marks")
  await window.mouse.move(0, 400)
  const sentence = await window
    .getByTestId("transcript")
    .getByText("The scripted answer: this project has 3 files", { exact: false })
    .last()
    .boundingBox()
  await window.mouse.move(sentence!.x + 160, sentence!.y + 12)
  await window.mouse.down()
  await window.mouse.move(sentence!.x + 440, sentence!.y + 12, { steps: 8 })
  await window.mouse.up()
  await window.getByRole("toolbar", { name: "Actions on the selected text" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("selection-actions")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await window.waitForTimeout(300)
  await shoot("selection-actions-dark")
  await window.evaluate(() => document.documentElement.removeAttribute("data-theme"))
  await window.keyboard.press("Escape")
  await window.mouse.click(0, 400)
  await window
    .getByTestId("transcript-item")
    .filter({ has: window.getByTestId("message-actions") })
    .first()
    .hover()
  await window.waitForTimeout(300)
  await shoot("message-actions")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await window.waitForTimeout(300)
  await shoot("message-actions-dark")
  await window.evaluate(() => document.documentElement.removeAttribute("data-theme"))
  // Stands for the transcript.messageActions setting, which outlives the run.
  await window.evaluate(() =>
    document.querySelector(".iv-transcript")?.setAttribute("data-message-actions", "floating"),
  )
  const answer = window.locator('[data-testid="message-actions"]').last().locator("..")
  await window.getByTestId("transcript").evaluate((list) => (list.scrollTop = list.scrollHeight))
  await window.waitForTimeout(300)
  const answerBox = (await answer.boundingBox())!
  await window.mouse.move(answerBox.x + 40, answerBox.y + answerBox.height - 20)
  await window.waitForTimeout(300)
  await shoot("message-actions-floating")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await window.waitForTimeout(300)
  await shoot("message-actions-floating-dark")
  await window
    .getByTestId("transcript-item")
    .filter({ has: window.locator('[data-role="user"]') })
    .last()
    .hover({ position: { x: 12, y: 12 } })
  await window.waitForTimeout(300)
  await shoot("message-actions-floating-user-dark")
  await window.evaluate(() => {
    document.documentElement.removeAttribute("data-theme")
    document.querySelector(".iv-transcript")?.setAttribute("data-message-actions", "inline")
  })
  // Pins: a part of the answer over text and code, and the question of its turn pinned whole.
  await window.mouse.move(0, 400)
  const fixed = window.getByTestId("transcript").getByText("Fixed.", { exact: false }).last()
  await fixed.scrollIntoViewIfNeeded()
  const fixedLine = (await fixed.boundingBox())!
  await window.mouse.move(fixedLine.x + 1, fixedLine.y + 12)
  await window.mouse.down()
  await window.mouse.move(fixedLine.x + 330, fixedLine.y + 12, { steps: 8 })
  await window.mouse.up()
  await window.getByRole("button", { name: "Pin selection" }).click()
  await window.locator(".iv-message-highlights__box").first().waitFor()
  const question = window
    .getByTestId("transcript-item")
    .filter({ has: window.locator('.iv-message-actions[data-role="user"]') })
    .last()
  await question.scrollIntoViewIfNeeded()
  await question.hover()
  await question.getByRole("button", { name: "Pin", exact: true }).click()
  await question.locator(".iv-message-gutter").waitFor()
  await window.mouse.move(0, 400)
  await window.waitForTimeout(300)
  await shoot("pins")
  const pinnedBox = (await window.locator(".iv-message-highlights__box").first().boundingBox())!
  await window.mouse.move(pinnedBox.x + 20, pinnedBox.y + 10)
  await window.locator(".iv-message-highlights__action").waitFor()
  await window.waitForTimeout(300)
  await shoot("pins-unpin")
  await window
    .getByRole("listbox", { name: "Jump to a message" })
    .getByRole("option")
    .last()
    .hover()
  await window.getByTestId("message-card").waitFor()
  await window.waitForTimeout(300)
  await shoot("pins-mark-card")
  await window.mouse.move(0, 400)
  await window.getByRole("button", { name: "Pins" }).click()
  await window.getByTestId("pin-row").first().waitFor()
  await window.waitForTimeout(300)
  await shoot("pins-card")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await window.waitForTimeout(300)
  await shoot("pins-card-dark")
  await window.evaluate(() => document.documentElement.removeAttribute("data-theme"))
  await window.keyboard.press("Escape")
  await window.mouse.move(0, 400)
  await window.getByRole("link", { name: "Issue #49" }).first().hover()
  await window.getByLabel("The order list crashes on an empty page").waitFor()
  await window.waitForTimeout(300)
  await shoot("issue-reference")
  await window.mouse.move(0, 400)
  await window.getByRole("link", { name: "acme/checkout-kit#12" }).first().hover()
  await window.getByLabel("Render an empty state when a list has no rows").waitFor()
  await window.waitForTimeout(300)
  await shoot("issue-reference-url")
  await window.mouse.move(0, 400)
  await window
    .getByTestId("transcript")
    .getByText("export function OrderList({", { exact: false })
    .last()
    .hover()
  await window.getByRole("button", { name: "Copy" }).last().waitFor()
  await window.waitForTimeout(300)
  await shoot("answer-code-copy")
  const answerImage = window.getByRole("button", {
    name: "Open image: The order list on a fresh account",
  })
  await answerImage.scrollIntoViewIfNeeded()
  await window.waitForTimeout(300)
  await shoot("answer-image")
  await answerImage.click()
  await window.getByRole("dialog").getByRole("heading", { name: "empty-orders.png" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("answer-image-viewer")
  await window.keyboard.press("Escape")
  await window.getByRole("dialog").waitFor({ state: "detached" })
  await scrollUpTo(window.getByTestId("turn-line").last())
  await window.getByTestId("turn-line").last().click()
  await window.getByTestId("turn-step").first().waitFor()
  await window.waitForTimeout(300)
  await shoot("turn-unfolded")
  await window.getByTestId("step-summary").filter({ hasText: "Edited 3 files" }).click()
  await window
    .getByRole("button", { name: /^list\.tsx/ })
    .first()
    .hover()
  await window.getByLabel("Change preview").waitFor()
  await window.waitForTimeout(300)
  await shoot("edit-change-preview")
  await window
    .getByLabel("Change preview")
    .locator(".iv-diff-text")
    .evaluate((diff) => diff.scrollTo({ left: diff.scrollWidth }))
  await window.waitForTimeout(100)
  await shoot("edit-change-preview-scrolled")
  await window.mouse.move(0, 400)
  await window.getByRole("region", { name: "Changed files" }).last().scrollIntoViewIfNeeded()
  await window.waitForTimeout(300)
  await shoot("changed-files")
  await window
    .getByRole("region", { name: "Changed files" })
    .last()
    .getByRole("button", { name: /^list\.tsx/ })
    .hover()
  await window.getByLabel("Change preview").waitFor()
  await window.waitForTimeout(300)
  await shoot("changed-files-change-preview")
  await window.mouse.move(0, 400)
  await window
    .getByRole("region", { name: "Changed files" })
    .last()
    .getByRole("button", { name: /^page\.ts/ })
    .click()
  await window.getByTestId("outside-diff").waitFor()
  await window.waitForTimeout(300)
  await shoot("outside-diff")
  await window
    .getByRole("region", { name: "Open files" })
    .getByRole("tab")
    .first()
    .click({ button: "right" })
  await window.getByRole("menuitem", { name: "Close", exact: true }).click()
  await window.getByTestId("tab").first().click({ button: "right" })
  await window.getByRole("menuitem", { name: "Close", exact: true }).waitFor()
  await window.waitForTimeout(300)
  await shoot("session-tab-menu")
  await window.keyboard.press("Escape")
  await sendMessage(window, "Add tests for the order totals")
  await window.getByTestId("question-sheet").waitFor()
  await window.waitForTimeout(300)
  await shoot("question")
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  await window.getByTestId("working-question").waitFor()
  await window.waitForTimeout(300)
  await shoot("working-panel-question")
  const prTab = window.getByTestId("tab").filter({ hasText: "How many files are there?" })
  await prTab.locator(".iv-status-tile").waitFor()
  // Off the tabs, so none shows its close button.
  await window.mouse.move(0, 400)
  await shoot("tab-pr-badge")
  await prTab.hover()
  await window.waitForTimeout(200)
  await shoot("tab-pr-badge-hover")
  await window.getByTestId("session-card").waitFor()
  await window.waitForTimeout(300)
  await shoot("tab-pr-card")
  await window.getByTestId("session-card").getByText("Closes #7, #8 · Mentions #9").click()
  await window.waitForTimeout(300)
  await shoot("tab-pr-card-issues")
  const site = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" })
    response.end(
      `<!doctype html><title>Pull request #12</title><body style="font:15px system-ui;margin:32px"><h1>Count the files</h1><p>A page served on localhost, opened in the browser view.</p><a href="/next" target="_blank">A link to a new tab</a></body>`,
    )
  })
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done))
  await window.keyboard.press("Escape")
  await window.mouse.move(600, 500)
  await window.getByTestId("session-card").waitFor({ state: "hidden" })
  const { port } = site.address() as { port: number }
  await window.evaluate((url) => void globalThis.open(url), `http://127.0.0.1:${port}/pull/12`)
  await window.getByRole("tab", { name: "Pull request #12" }).waitFor()
  await window.waitForTimeout(800)
  // The page is a view of its own over the window, which a capture of the window leaves out; under
  // a menu, the window draws a capture of it in its place.
  await window.getByRole("tab", { name: "Pull request #12" }).click({ button: "right" })
  await window.getByRole("menuitem", { name: "Dialog" }).waitFor()
  await window.locator(".iv-web-page__capture").waitFor()
  await window.waitForTimeout(300)
  await shoot("browser-view-menu")
  await window.getByRole("menuitem", { name: "Close", exact: true }).click()
  site.close()
  await window.mouse.move(0, 400)
  await prTab.click()
  await window.getByTestId("question-sheet").waitFor()
  await window.waitForTimeout(300)
  await window.keyboard.press("1")
  await window.getByText("Choose one or more").waitFor()
  await window.keyboard.press("Space")
  await window.keyboard.press("ArrowDown")
  await window.keyboard.press("Space")
  await shoot("question-multiple")
  await window.keyboard.press("Enter")
  await window.getByTestId("question-sheet").waitFor({ state: "detached" })
  await window.getByTestId("transcript").getByText("Thanks, I'll write them that way.").waitFor()
  await window.waitForTimeout(300)
  await shoot("question-answered")
  await sendMessage(window, "Does the orders folder type check?")
  await window.getByText("Approval needed").waitFor()
  await window.waitForTimeout(300)
  await shoot("sent-message-approval")
  await window.getByRole("radio", { name: "Allow" }).focus()
  await window.keyboard.press("Enter")
  await window.getByText("Approval needed").waitFor({ state: "detached" })
  await window
    .getByTestId("transcript")
    .getByText("The orders folder type checks with no error.")
    .waitFor()
  await window.waitForTimeout(300)
  await shoot("sent-message-after-approval")
  await sendMessage(window, "Run the tests")
  await window.getByText("Approval needed").waitFor()
  await shoot("approval")
  await window.getByRole("textbox", { name: "Message" }).click()
  await window.keyboard.type("Leave the e2e tests out of this, they fail like this: ")
  await pasteScreenshot()
  await window.getByTestId("draft-images").waitFor()
  await window.keyboard.press("Enter")
  await window.getByTestId("composer-pending").waitFor()
  await window.waitForTimeout(300)
  await shoot("steer-pending")
  await window.getByRole("radio", { name: "Allow" }).focus()
  await window.keyboard.press("Enter")
  await window.getByTestId("turn-steer").waitFor()
  await window.getByTestId("composer-pending").waitFor({ state: "detached" })
  await window.waitForTimeout(300)
  await shoot("steer")
  await window.locator('[data-testid="turn"][data-live] [data-testid="turn-line"]').hover()
  await window.waitForTimeout(300)
  await shoot("turn-live-hover")
  const sidebar = window.getByRole("complementary")
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  await sidebar.getByTestId("working-session").waitFor()
  await window.waitForTimeout(300)
  await shoot("working-panel")
  await sidebar
    .getByTestId("working-panel")
    .getByText(/^Working ·/)
    .click()
  await sidebar.getByTestId("working-session").waitFor({ state: "hidden" })
  await window.waitForTimeout(300)
  await shoot("working-panel-folded")
  await sidebar
    .getByTestId("working-panel")
    .getByText(/^Working ·/)
    .click()
  await sidebar.getByTestId("working-session").getByRole("button").first().click()
  await sidebar.getByTestId("working-panel").waitFor({ state: "detached" })
  // Held halfway, then sent back with Escape so the scenario keeps its order.
  const holdDrag = async (item: Locator, dx: number, dy: number, name: string) => {
    const box = (await item.boundingBox())!
    const x = box.x + Math.min(40, box.width / 2)
    const y = box.y + box.height / 2
    await window.mouse.move(x, y)
    await window.mouse.down()
    await window.mouse.move(x + dx, y + dy, { steps: 12 })
    await window.waitForTimeout(400)
    await shoot(name)
    await window.keyboard.press("Escape")
    await window.mouse.up()
    await window.waitForTimeout(400)
  }
  const tabs = window.getByTestId("tab")
  await holdDrag(tabs.first(), (await tabs.nth(1).boundingBox())!.width * 1.4, 0, "tab-drag")
  const rows = sidebar.getByTestId("session-item")
  if ((await rows.count()) > 1)
    await holdDrag(
      rows.first(),
      0,
      (await rows.nth(1).boundingBox())!.height * 1.4,
      "session-row-drag",
    )
  const closeTab = async (title: string) => {
    const tab = window.getByTestId("tab").filter({ hasText: title }).first()
    await tab.hover()
    await tab.getByRole("button", { name: `Close ${title}`, includeHidden: true }).click()
  }
  await closeTab("How many files are there?")
  await window.getByRole("button", { name: "Stop and close" }).waitFor()
  await window.waitForTimeout(400)
  await shoot("close-running-tab")
  await window.getByRole("button", { name: "Stop and close" }).click()
  await window.getByRole("dialog").waitFor({ state: "detached" })
  await sidebar.getByText(/^Inactive sessions/).click()
  await sidebar
    .getByTestId("inactive-session")
    .filter({ hasText: "How many files are there?" })
    .click()
  // A stopped turn's steps are folded, and a folded step hides its failed calls.
  await window.getByTestId("step-summary").last().click()
  await window.getByText("Not answered:").waitFor()
  await window.waitForTimeout(300)
  await shoot("approval-not-answered")
  // Its next turn starts a task, then makes more calls than a transcript page holds.
  await sendMessage(window, "Start the dev server, then check every order route")
  await window.getByTestId("background-line").waitFor()
  // A tab off screen keeps only the transcript's last page, which no longer holds the task.
  await window.getByTestId("tab").first().click()
  await window.getByTestId("tab").filter({ hasText: "How many files are there?" }).click()
  await window.getByTestId("background-line").click()
  await window.getByTestId("background-task").waitFor()
  await window.getByTestId("task-details").hover()
  await window.waitForTimeout(500)
  await shoot("background-task-before-page")
  await window.getByTestId("task-stop").first().hover()
  await window.waitForTimeout(300)
  await shoot("background-task-stop-hover")
  await window.getByTestId("task-details").first().click()
  const viewSheet = window.getByTestId("view-sheet")
  await viewSheet.getByRole("tab").first().click({ button: "right" })
  await window.getByRole("menuitem", { name: "Beside chat" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("task-view-move-to")
  await window.getByRole("menuitem", { name: "Beside chat" }).click()
  await viewSheet.waitFor({ state: "detached" })
  await window.waitForTimeout(300)
  await shoot("task-view-beside-chat")
  await window
    .getByRole("region", { name: "Open files" })
    .getByRole("tab")
    .first()
    .click({ button: "right" })
  await window.getByRole("menuitem", { name: "Close", exact: true }).click()
  await window.getByTestId("task-stop").first().click()
  await window.getByTestId("task-stopping").waitFor()
  await window.getByText("Stopped", { exact: true }).waitFor()
  await window.waitForTimeout(300)
  await shoot("background-task-stopped")
  await window
    .getByTestId("session-item")
    .filter({ hasText: "How many" })
    .getByTestId("session-title")
    .click({ button: "right" })
  await window.getByRole("menuitem", { name: "Copy scripted agent session ID" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("session-row-context-menu")
  await window.keyboard.press("Escape")
  await sendMessage(window, "Review the branch against the standards")
  await window.getByText("The review is done: two violations to fix.").first().waitFor()
  await window
    .getByTestId("background-task")
    .filter({ hasText: "Standards review of branch" })
    .getByTestId("task-details")
    .click()
  await window.getByTestId("task-prompt").waitFor()
  await window.waitForTimeout(400)
  await shoot("subagent-prompt-and-message")
  await window.getByTestId("view-sheet").getByRole("button", { name: "Close" }).last().click()
  await window.getByTestId("view-sheet").waitFor({ state: "detached" })
  await closeTab("How many files are there?")
  await window.getByRole("button", { name: "Stop and close" }).click()
  await window.getByRole("dialog").waitFor({ state: "detached" })
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  await closeTab("New session")
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  await sidebar.getByText(/^Inactive sessions/).click()
  await sidebar.getByTestId("inactive-session").nth(1).waitFor()
  await window.waitForTimeout(300)
  await shoot("inactive-sessions")
  await sidebar.getByText(/^Inactive sessions/).hover()
  await sidebar.getByRole("button", { name: "Actions for the inactive sessions" }).click()
  await window.getByRole("menuitem", { name: "Archive all" }).hover()
  await window.waitForTimeout(300)
  await shoot("inactive-sessions-menu")
  await window.getByRole("menuitem", { name: "Delete all…" }).click()
  await window.getByRole("dialog").waitFor()
  await window.waitForTimeout(400)
  await shoot("delete-all-inactive")
  await window.getByRole("dialog").getByRole("button", { name: "Cancel" }).click()
  await window.getByRole("dialog").waitFor({ state: "detached" })
  const inactive = sidebar.getByTestId("inactive-session").first()
  await inactive.hover()
  await inactive.getByRole("button", { name: /^Actions for/ }).click()
  await window.getByRole("menuitem", { name: "Archive" }).waitFor()
  await window.getByRole("menuitem", { name: "Archive" }).hover()
  await window.waitForTimeout(300)
  await shoot("session-menu")
  await window.getByRole("menuitem", { name: "Archive" }).click()
  await window.getByRole("menuitem").first().waitFor({ state: "detached" })
  await window.keyboard.press(process.platform === "darwin" ? "Meta+Shift+A" : "Control+Shift+A")
  await sidebar.getByTestId("archived-session").first().waitFor()
  await window.waitForTimeout(300)
  await shoot("archived-sessions")
  await window.keyboard.press("Escape")
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("treeitem", { name: "src", exact: true }).click()
  await sidebar.getByRole("treeitem", { name: "orders", exact: true }).click()
  await sidebar.getByRole("treeitem", { name: "list.tsx", exact: true }).waitFor()
  await window.waitForFunction(() =>
    Array.from(document.querySelectorAll<HTMLImageElement>(".iv-tree__icon img")).every(
      (img) => img.complete && img.naturalWidth > 0,
    ),
  )
  await window.waitForTimeout(300)
  await shoot("files-tab")
  await sidebar.getByRole("button", { name: "Search in files" }).click()
  await window.keyboard.type("order")
  await sidebar.getByText(/results? in \d+ files?/).waitFor()
  await window.waitForTimeout(300)
  await shoot("files-search")
  await sidebar.getByRole("button", { name: "Back to the files" }).click()
  await sidebar.getByRole("treeitem", { name: "src", exact: true }).waitFor()
  await sidebar.getByRole("button", { name: /^Folder shown:/ }).click()
  await window.getByRole("menuitemradio", { name: /docs-adr/ }).waitFor()
  await window.waitForTimeout(300)
  await shoot("files-folder-menu")
  await window.getByRole("menuitemradio", { name: /docs-adr/ }).click()
  await sidebar.getByRole("button", { name: /^Folder shown: .*docs-adr/ }).waitFor()
  await window.waitForTimeout(400)
  await shoot("files-other-folder")
  await sidebar.getByRole("button", { name: /^Folder shown:/ }).click()
  await window.getByRole("menuitemradio").first().click()
  await sidebar.getByRole("treeitem", { name: "src", exact: true }).waitFor()
  // A commit ahead of origin and uncommitted edits, for the Changes tab's two lists.
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, env: gitEnv })
  git("remote", "set-head", "origin", "main")
  writeFileSync(join(repo, "src/orders/empty-page.ts"), "export const EMPTY_PAGE = []\n")
  git("add", "src/orders/empty-page.ts")
  git("commit", "--quiet", "-m", "empty page")
  writeFileSync(join(repo, "README.md"), "hello\n\nOrders, with totals in cents.\n")
  writeFileSync(join(repo, "src/main.ts"), 'import { total } from "./orders/total.ts"\n')
  writeFileSync(join(repo, "NOTES.md"), "- empty page\n")
  // Long enough for its name and its folder to be cut.
  const longChange =
    "src/orders/pricing/discounts/seasonal/order-total-with-discounts-and-shipping-rules.ts"
  mkdirSync(join(repo, dirname(longChange)), { recursive: true })
  writeFileSync(join(repo, longChange), "")
  await sidebar.getByRole("tab", { name: /^Changes/ }).click()
  await sidebar
    .getByRole("list", { name: "Committed changes" })
    .getByText("empty-page.ts")
    .waitFor()
  await sidebar.getByRole("list", { name: "Uncommitted changes" }).getByText("NOTES.md").waitFor()
  await window.waitForTimeout(300)
  await shoot("changes-tab")
  rmSync(join(repo, "src/orders/pricing"), { recursive: true })
  await sidebar.getByRole("list", { name: "Uncommitted changes" }).getByText("README.md").hover()
  await window.getByRole("button", { name: "Discard the changes to README.md" }).hover()
  await window.getByText("Discard changes…").waitFor()
  await window.waitForTimeout(300)
  await shoot("discard-tooltip")
  await window.getByRole("button", { name: "Discard the changes to README.md" }).click()
  await window.getByRole("dialog").waitFor()
  await window.waitForTimeout(300)
  await shoot("discard-dialog")
  await window.keyboard.press("Escape")
  await window.getByRole("dialog").waitFor({ state: "detached" })
  await sidebar.getByRole("list", { name: "Uncommitted changes" }).getByText("README.md").click()
  const diffView = window.locator(".iv-diff-view")
  const addedLines = diffView.locator(".cm-line.iv-diff-line--added")
  const from = (await addedLines.first().boundingBox())!
  const to = (await addedLines.last().boundingBox())!
  await window.mouse.move(from.x + 4, from.y + from.height / 2)
  await window.mouse.down()
  await window.mouse.move(to.x + 120, to.y + to.height / 2, { steps: 5 })
  await window.mouse.up()
  await window.waitForTimeout(300)
  await shoot("diff-tab")
  await sidebar.getByRole("button", { name: "View all changes" }).click()
  const allChanges = window.locator(".iv-all-changes")
  await allChanges.locator(".iv-all-changes__file").nth(1).waitFor()
  await window.waitForTimeout(300)
  await shoot("all-changes")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await window.waitForTimeout(300)
  await shoot("all-changes-dark")
  await window.evaluate(() => document.documentElement.removeAttribute("data-theme"))
  const firstLine = allChanges.locator(".cm-line").first()
  await firstLine.hover()
  await allChanges.locator(".iv-review-gutter .cm-gutterElement").nth(1).click()
  await allChanges.getByLabel("Comment").fill("Keep the cents.")
  await shoot("all-changes-writing")
  await allChanges.getByRole("button", { name: "Add to review" }).click()
  await allChanges.getByText("1 draft").waitFor()
  await allChanges.locator(".iv-review-draft svg").waitFor()
  await window.waitForTimeout(300)
  await shoot("all-changes-draft")
  await allChanges.getByRole("button", { name: "Discard all" }).click()
  await allChanges.getByText("No drafts").waitFor()
  mkdirSync(join(repo, "scratch"))
  for (let i = 1; i <= 60; i++) writeFileSync(join(repo, "scratch", `generated-file-${i}.txt`), "x")
  await sidebar
    .getByRole("list", { name: "Uncommitted changes" })
    .getByText("generated-file-60.txt")
    .waitFor()
  await sidebar.getByRole("list", { name: "Uncommitted changes" }).getByText("README.md").hover()
  await window.getByRole("button", { name: "Discard all uncommitted changes" }).click()
  await window
    .getByRole("dialog")
    .getByRole("button", { name: /^Discard/ })
    .last()
    .waitFor()
  await window.waitForTimeout(300)
  await shoot("discard-all-dialog")
  await window.keyboard.press("Escape")
  await window.getByRole("dialog").waitFor({ state: "detached" })
  // The focus comes back to Discard all, whose tooltip covers the panel tabs.
  await window.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("treeitem", { name: "list.tsx", exact: true }).click()
  await sidebar.getByRole("treeitem", { name: "total.ts", exact: true }).click()
  await window.getByRole("textbox", { name: "total.ts" }).getByText("formatTotal").waitFor()
  await window.waitForTimeout(300)
  await shoot("open-file")
  await window
    .getByRole("region", { name: "Open files" })
    .getByRole("tab", { name: "total.ts" })
    .click({ button: "right" })
  await window.getByRole("menuitem", { name: "Show in Finder" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("file-tab-menu")
  await window.keyboard.press("Escape")
  const longName = "order-total-with-discounts-taxes-and-shipping-rules.test.ts"
  writeFileSync(join(repo, longName), "")
  await sidebar.getByRole("treeitem", { name: longName, exact: true }).click()
  const longTab = window
    .getByRole("region", { name: "Open files" })
    .getByRole("tab", { name: longName })
  await longTab.waitFor()
  await window.waitForTimeout(300)
  await shoot("long-file-tab")
  await longTab.click({ button: "middle" })
  await longTab.waitFor({ state: "detached" })
  mkdirSync(join(repo, "assets"))
  copyFileSync(join(desktopDir, "build/icon.png"), join(repo, "assets/logo.png"))
  copyFileSync(join(desktopDir, "build/icon.svg"), join(repo, "assets/mark.svg"))
  for (const [name, file] of [
    ["image-file", "logo.png"],
    ["svg-file", "mark.svg"],
  ] as const) {
    if (file === "logo.png")
      await sidebar.getByRole("treeitem", { name: "assets", exact: true }).click()
    await sidebar.getByRole("treeitem", { name: file, exact: true }).click()
    await window.getByText(/^\d+ × \d+ · /).waitFor()
    await window.waitForTimeout(300)
    await shoot(name)
  }
  await sidebar.getByRole("treeitem", { name: "total.ts", exact: true }).click()
  await window.getByRole("textbox", { name: "total.ts" }).getByText("formatTotal").waitFor()
  for (const [name, label] of [
    ["resize-files-card", "Resize the files card"],
    ["resize-sidebar", "Resize the sidebar"],
  ] as const) {
    const box = await window.getByRole("separator", { name: label }).boundingBox()
    if (box === null) throw new Error(`No handle: ${label}`)
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await window.mouse.move(x, y)
    await window.mouse.down()
    await window.mouse.move(x + (name === "resize-sidebar" ? 12 : -12), y, { steps: 3 })
    await window.waitForTimeout(300)
    await shoot(name)
    await window.mouse.up()
    await window.getByRole("separator", { name: label }).dblclick()
  }
  await window.getByRole("textbox", { name: "total.ts" }).getByText("formatTotal").first().click()
  await window.keyboard.type(" ")
  await window.keyboard.press(
    process.platform === "darwin" ? "Meta+Shift+Backspace" : "Control+Shift+Backspace",
  )
  await window.getByRole("dialog").waitFor()
  await window.waitForTimeout(300)
  await shoot("archive-unsaved-edits")
  await window.getByRole("dialog").getByRole("button", { name: "Cancel" }).click()
  await window.getByRole("dialog").waitFor({ state: "detached" })
  await window.keyboard.press(process.platform === "darwin" ? "Meta+S" : "Control+S")
  const card = window.getByRole("region", { name: "Open files" })
  await card.getByRole("button", { name: "Full width" }).click()
  await card.getByRole("button", { name: "Beside chat" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("full-width-file")
  await card.getByRole("tab", { name: "Session", exact: true }).click()
  await window.getByRole("textbox", { name: "Message" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("full-width-session")
  await window.getByRole("button", { name: "Toggle sidebar" }).click()
  await window.waitForTimeout(300)
  await shoot("sidebar-hidden")
  await window.getByRole("button", { name: "Toggle sidebar" }).click()
  await window.keyboard.press(process.platform === "darwin" ? "Meta+Comma" : "Control+Comma")
  await window.getByRole("navigation", { name: "Settings sections" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("settings")
  await window
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Installed" })
    .click()
  await window.getByText(/^Running · /).waitFor()
  await window.waitForTimeout(300)
  await shoot("settings-installed")
  await window
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Updates" })
    .click()
  await window.getByRole("heading", { name: "Updates" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("settings-updates")
  const sendUpdate = (state: object) =>
    app.evaluate(({ BrowserWindow }, update) => {
      for (const win of BrowserWindow.getAllWindows())
        win.webContents.send("ivin:update:state", update)
    }, state)
  await sendUpdate({
    kind: "ready",
    current: "0.3.2",
    version: "0.4.0",
    notes:
      "### Features\n\n- show a session whose agent runs background tasks as in background\n- resize the files card and show file icons in its tabs\n\n### Fixes\n\n- keep a running step's calls where the user wheeled up",
    url: "https://github.com/pchmn-labs/ivin/releases/tag/v0.4.0",
  })
  await window.getByText("What's new in 0.4.0").waitFor()
  await window.waitForTimeout(300)
  await shoot("settings-updates-ready")
  await sendUpdate({ kind: "idle", current: "0.3.2" })
  await window
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Command line" })
    .click()
  await window.getByRole("heading", { name: "Command line" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("settings-command-line")
  await window
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Files" })
    .first()
    .click()
  await window.getByRole("switch", { name: "Show folder icons" }).click()
  await window.waitForTimeout(300)
  await shoot("settings-files")
  await window
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Appearance" })
    .click()
  const choose = async (field: string, option: string) => {
    await window.getByRole("combobox", { name: field }).click()
    await window.getByRole("option", { name: option }).click()
    await window.getByRole("listbox").waitFor({ state: "detached" })
  }
  await choose("Projects", "Strip")
  await window.getByRole("combobox", { name: "Layout" }).click()
  await window.getByRole("listbox").waitFor()
  await window.waitForTimeout(300)
  await shoot("settings-select-open")
  await window.evaluate(() => document.documentElement.setAttribute("data-theme", "forest-dark"))
  await window.waitForTimeout(300)
  await shoot("settings-select-open-dark")
  await window.evaluate(() => document.documentElement.setAttribute("data-surface", "relief"))
  await window.waitForTimeout(300)
  await shoot("settings-select-open-relief-dark")
  await window.evaluate(() => {
    document.documentElement.removeAttribute("data-theme")
    document.documentElement.setAttribute("data-surface", "flat")
  })
  await window.getByRole("option", { name: "One plane" }).click()
  await window.getByRole("listbox").waitFor({ state: "detached" })
  await window.waitForTimeout(300)
  await shoot("settings-appearance")
  await window.getByRole("button", { name: "Back to sessions" }).click()
  await window.getByRole("group", { name: "Projects" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("one-plane")
  await window.getByRole("button", { name: "Toggle sidebar" }).click()
  await window.waitForTimeout(300)
  await shoot("one-plane-sidebar-hidden")
  await window.getByRole("button", { name: "Toggle sidebar" }).click()
  await window.keyboard.press(process.platform === "darwin" ? "Meta+Comma" : "Control+Comma")
  await window
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Appearance" })
    .click()
  await choose("Projects", "Rail")
  await window.getByRole("button", { name: "Back to sessions" }).click()
  // The narrowest sidebar, where the project row must still hold its tabs and Project actions.
  await window.evaluate(() =>
    document
      .querySelector<HTMLElement>(".iv-app__card")
      ?.style.setProperty("--iv-card-width", "240px"),
  )
  await sidebar.getByRole("tab", { name: /^Changes/ }).click()
  await window.waitForTimeout(300)
  await shoot("narrowest-sidebar-rail")
  await window.evaluate(() =>
    document.querySelector<HTMLElement>(".iv-app__card")?.style.removeProperty("--iv-card-width"),
  )
  // The settings file outlives the run, so the next run starts on Floating cards again.
  await window.keyboard.press(process.platform === "darwin" ? "Meta+Comma" : "Control+Comma")
  await window
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Appearance" })
    .click()
  await choose("Projects", "Strip")
  await choose("Layout", "Floating cards")
  await window.getByRole("button", { name: "Back to sessions" }).click()
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("treeitem", { name: "list.tsx", exact: true }).waitFor()
  await window.waitForTimeout(300)
  await shoot("files-tab-no-folder-icons")
  await window.keyboard.press(process.platform === "darwin" ? "Meta+Comma" : "Control+Comma")
  await window
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Files" })
    .first()
    .click()
  await window.waitForTimeout(300)
  await window.getByRole("switch", { name: "Show folder icons" }).click()
  await window.getByRole("switch", { name: "Show folder icons", checked: true }).waitFor()
  await window.getByRole("button", { name: "Back to sessions" }).click()
  await sidebar.getByRole("treeitem", { name: "src", exact: true }).locator("img").waitFor()
  // A worktree deleted while its agent waits on the user: the picker comes once the turn ends.
  await sidebar.getByRole("tab", { name: /^Sessions/ }).click()
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  await window.getByTestId("working-folder-picker").click()
  await window.getByRole("option", { name: /docs\/adr/ }).click()
  await sendMessage(window, "Document the order totals")
  await window
    .getByTestId("transcript")
    .getByText(/^The scripted answer/)
    .waitFor()
  await sendMessage(window, "Fix the empty order page")
  await window
    .getByTestId("transcript")
    .getByText(/^Worked for .* tool calls/)
    .waitFor()
  // The window opens in the background, unfocused, so a turn that ends leaves its check.
  await window.locator("[data-done]").first().waitFor()
  await window.waitForTimeout(300)
  await shoot("unseen-session")
  await sendMessage(window, "Add tests for the order totals")
  await window.getByTestId("question-sheet").waitFor()
  execFileSync("git", ["worktree", "remove", "--force", join(repo, ".worktrees", "docs-adr")], {
    cwd: repo,
    env: gitEnv,
  })
  // The server checks the folder when the session's tab opens.
  await window.getByTestId("tab").first().click()
  await window.getByTestId("tab").filter({ hasText: "Document the order totals" }).click()
  await window.getByTestId("session-location").getByText("Worktree deleted").waitFor()
  await window.getByTestId("question-sheet").waitFor()
  await window.waitForTimeout(300)
  await shoot("worktree-deleted-while-waiting")
  await window.keyboard.press("1")
  await window.getByText("Choose one or more").waitFor()
  await window.keyboard.press("Space")
  await window.keyboard.press("Enter")
  await window.getByText("Where should the agent continue?").waitFor()
  await window.waitForTimeout(300)
  await shoot("worktree-deleted-picker")
  await window
    .getByTestId("pick-working-folder")
    .getByText("Current checkout", { exact: true })
    .click()
  await window.getByRole("button", { name: "Continue here" }).click()
  await window.getByRole("textbox", { name: "Message" }).waitFor()
  // A repository git cannot read: the lists and the status fail instead of showing nothing.
  appendFileSync(join(repo, ".git/config"), "[broken\n")
  // The status is read again after a change on disk.
  writeFileSync(join(repo, "notes.txt"), "a change")
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("button", { name: "Retry" }).first().waitFor()
  await window.waitForTimeout(300)
  await shoot("files-git-failure")
  await window.getByTestId("branch-picker").click()
  await window.getByTestId("branch-picker-git-message").waitFor()
  await window.waitForTimeout(300)
  await shoot("branch-picker-git-failure")
  await window.keyboard.press("Escape")
  // A workspace of two repositories with changes in both, for the trust dialog and the Changes chips.
  const workspaceDir = realpathSync(makeTempDir("workspace"))
  const gitIn = (dir: string, ...args: string[]) =>
    execFileSync("git", args, { cwd: dir, env: gitEnv, encoding: "utf8" }).trim()
  const workspaceRepo = (name: string) => {
    const dir = join(workspaceDir, name)
    mkdirSync(join(dir, "src"), { recursive: true })
    writeFileSync(join(dir, "src/index.ts"), "export {}\n")
    gitIn(dir, "init", "--quiet", "-b", "main")
    gitIn(dir, "add", ".")
    gitIn(dir, "commit", "--quiet", "-m", "first")
    gitIn(workspaceDir, "init", "--quiet", "--bare", `${dir}.origin.git`)
    gitIn(dir, "remote", "add", "origin", `${dir}.origin.git`)
    gitIn(dir, "push", "--quiet", "origin", "main")
    gitIn(dir, "remote", "set-head", "origin", "main")
    return dir
  }
  const apiDir = workspaceRepo("api")
  workspaceRepo("web")
  const workspaceFile = join(workspaceDir, "shop.code-workspace")
  writeFileSync(workspaceFile, JSON.stringify({ folders: [{ path: "api" }, { path: "web" }] }))
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] })
  }, workspaceFile)
  await window.getByRole("button", { name: "my-project, switch project" }).click()
  await window.getByRole("menuitem", { name: "Open folder…" }).click()
  await window.getByRole("dialog").getByRole("button", { name: "Trust", exact: true }).waitFor()
  await window.waitForTimeout(300)
  await shoot("trust-workspace")
  await window.getByRole("dialog").getByRole("button", { name: "Trust", exact: true }).click()
  await window.getByTestId("project-name").getByText("shop").waitFor()
  await window
    .getByRole("main")
    .getByRole("button", { name: "New session", exact: true })
    .first()
    .click()
  // The folder also holds the origins, which Files must not show before the first message.
  await sidebar.getByRole("tab", { name: "Files" }).click()
  await sidebar.getByRole("treeitem", { name: "web" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("files-workspace-before-first-message")
  await window.getByTestId("working-folder-picker").click()
  await window.getByRole("option", { name: "New worktrees" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("working-folder-workspace")
  await window.keyboard.press("Escape")
  await box.click()
  await window.keyboard.type("#")
  await sheet.getByRole("option", { name: /^#21/ }).waitFor()
  await window.waitForTimeout(300)
  await shoot("reference-menu-workspace")
  await sheet.getByRole("button", { name: "All repositories" }).click()
  await sheet.getByRole("checkbox", { name: "web" }).click()
  await sheet.getByRole("option", { name: /^#21/ }).waitFor({ state: "detached" })
  await sheet.getByRole("checkbox", { name: "api" }).hover()
  await window.waitForTimeout(300)
  await shoot("reference-menu-workspace-repositories")
  await sheet.getByRole("button", { name: "api", exact: true }).click()
  await sheet.getByRole("option").first().click()
  await window.waitForTimeout(300)
  await shoot("reference-picked-workspace")
  await window.keyboard.press("Meta+A")
  await window.keyboard.press("Backspace")
  await window.getByTestId("working-folder-picker").click()
  await window.getByRole("option", { name: "api", exact: true }).click()
  await window.getByRole("option", { name: "Current checkout" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("working-folder-workspace-project")
  await window.keyboard.press("Escape")
  // Before its first message the session reads the checkouts.
  const webDir = join(workspaceDir, "web")
  writeFileSync(join(apiDir, "src/orders.ts"), "export const orders = []\n")
  gitIn(apiDir, "add", ".")
  gitIn(apiDir, "commit", "--quiet", "-m", "orders")
  writeFileSync(join(apiDir, "src/index.ts"), "export * from './orders.ts'\n")
  writeFileSync(join(webDir, "src/index.ts"), "export const page = 'orders'\n")
  writeFileSync(join(webDir, "src/status.ts"), "export const status = 'paid'\n")
  await sidebar.getByRole("tab", { name: /^Changes/ }).click()
  await sidebar.getByRole("button", { name: /^web \d/ }).waitFor()
  await window.waitForTimeout(300)
  await shoot("changes-workspace")
  await sidebar.getByRole("button", { name: /^web \d/ }).click()
  await window.waitForTimeout(300)
  await shoot("changes-workspace-filtered")
  await sidebar.getByRole("tab", { name: /^Sessions/ }).click()
  const mod = process.platform === "darwin" ? "Meta" : "Control"
  await window.keyboard.press(`${mod}+T`)
  await window
    .getByRole("tab", { name: /New session/ })
    .first()
    .waitFor()
  await window.getByRole("button", { name: "Settings" }).click()
  await window.getByRole("button", { name: "Sessions", exact: true }).click()
  await window.getByText("New tab opens").waitFor()
  await window.waitForTimeout(300)
  await shoot("settings-tabs")
  await window.keyboard.press("Escape")
  const terminalButton = window.getByRole("button", { name: "Terminal", exact: true })
  await terminalButton.waitFor()
  await window.waitForTimeout(300)
  await shoot("session-actions")
  await terminalButton.click()
  const terminal = window.locator(".xterm")
  await terminal.waitFor()
  await terminal.click()
  await window.keyboard.type("ls\ngit log --oneline -5\n")
  await window.waitForTimeout(1200)
  await shoot("terminal-output")
  await window.keyboard.press(`${mod}+F`)
  await window.keyboard.type("src")
  await window.waitForTimeout(400)
  await shoot("terminal-find")
  await window.keyboard.press("Escape")
  await window.getByRole("button", { name: "Open a view" }).click()
  await window.getByRole("menuitem", { name: /Terminal/ }).waitFor()
  await window.waitForTimeout(300)
  await shoot("terminal-launcher-menu")
  await window.keyboard.press("Escape")
  await terminal.click()
  await window.keyboard.type("exit 1\n")
  await window.getByText("The shell exited with code 1.").waitFor()
  await window.waitForTimeout(300)
  await shoot("terminal-exited")
  await window.getByRole("button", { name: "Open a view" }).click()
  await window.getByRole("menuitem", { name: /Browser/ }).click()
  await window.getByRole("textbox", { name: "Address" }).waitFor()
  await window.waitForTimeout(300)
  await shoot("blank-web-page")
  await window.keyboard.press(`${mod}+P`)
  await window.keyboard.type("total.ts")
  await window
    .getByRole("option", { name: /^total\.ts/ })
    .first()
    .click()
  const editor = window.getByRole("textbox", { name: "total.ts" })
  await editor.click()
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type("\nconst server = useL")
  await window.locator(".iv-lsp-completion-signature").waitFor({ timeout: 30_000 })
  await window.waitForTimeout(300)
  await shoot("completion")
  await window.keyboard.press("Escape")
  await window.keyboard.press("Backspace")
  await window.keyboard.type("LanguageServer(file, ", { delay: 80 })
  await window.locator(".cm-lsp-signature-tooltip").waitFor({ timeout: 30_000 })
  await window.waitForTimeout(300)
  await shoot("signature")
  await window.keyboard.press("Escape")
  const [server] = descendantsOf(app.process().pid!).filter((proc) =>
    proc.command.includes("node.mojom.NodeService"),
  )
  process.kill(server!.pid, "SIGKILL")
  await window
    .getByRole("alert")
    .getByText(/Restarting it/)
    .waitFor()
  await shoot("server-restarting")
} finally {
  await app.close()
}

const smallDir = join(outDir, "small")
mkdirSync(smallDir)
for (const path of written) {
  const small = join(smallDir, basename(path))
  // An agent reads this copy: the Retina capture costs it 2 to 4 times the tokens.
  execFileSync("sips", ["-Z", "1200", path, "--out", small], { stdio: "ignore" })
  console.log(relative(process.cwd(), small))
}
