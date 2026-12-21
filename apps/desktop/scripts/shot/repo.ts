import { execFileSync } from "node:child_process"
import { chmodSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

export const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: "ivin",
  GIT_AUTHOR_EMAIL: "ivin@example.com",
  GIT_COMMITTER_NAME: "ivin",
  GIT_COMMITTER_EMAIL: "ivin@example.com",
}

export const git = (dir: string, ...args: string[]) =>
  execFileSync("git", args, { cwd: dir, env: gitEnv, encoding: "utf8" }).trim()

// A repository with a linked worktree, a second branch and an origin, so the working folder menu
// and the branch picker have something to list.
export const makeRepo = (dir: string) => {
  const run = (...args: string[]) => git(dir, ...args)
  run("init", "--quiet", "-b", "main")
  writeFileSync(join(dir, "README.md"), "hello")
  writeFileSync(join(dir, ".gitignore"), "dist/\nnode_modules/\n")
  for (const file of [
    "src/orders/list.tsx",
    "src/orders/total.ts",
    "src/orders/total.test.ts",
    "src/main.ts",
    "src/orders/index.ts",
    "src/ui/index.ts",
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
  run("add", ".")
  run("commit", "--quiet", "-m", "first")
  run("worktree", "add", "--quiet", "-b", "docs/adr", join(dir, ".worktrees", "docs-adr"))
  run("branch", "fix/typo")
  run("init", "--quiet", "--bare", `${dir}.origin.git`)
  run("remote", "add", "origin", `${dir}.origin.git`)
  run("branch", "feat/remote")
  run("push", "--quiet", "origin", "main", "feat/remote")
  run("remote", "set-head", "origin", "main")
  run("branch", "-D", "--quiet", "feat/remote")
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
