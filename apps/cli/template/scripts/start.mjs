import { serve } from "@hono/node-server"
import { serveStatic } from "@hono/node-server/serve-static"
import { spawnSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { Hono } from "hono"
import { app as api } from "../server/app.ts"

const root = join(import.meta.dirname, "..")
const dist = join(root, "dist")

const newestIn = (path) => {
  if (!existsSync(path)) return 0
  const stats = statSync(path)
  if (!stats.isDirectory()) return stats.mtimeMs
  return Math.max(...readdirSync(path).map((name) => newestIn(join(path, name))), 0)
}

const sources = ["src", "index.html", "vite.config.ts", "package.json"].map((name) =>
  join(root, name),
)
const stale = Math.max(...sources.map(newestIn)) > newestIn(join(dist, "index.html"))

if (stale) {
  // Runs as the Node that runs this script: ivin's, where `node` is not on the PATH of a Dock launch.
  const build = spawnSync(
    process.execPath,
    [join(root, "node_modules/vite/bin/vite.js"), "build"],
    {
      cwd: root,
      stdio: "inherit",
    },
  )
  if (build.status !== 0) process.exit(build.status ?? 1)
}

const server = new Hono()
server.route("/", api)
server.use("*", serveStatic({ root: relative(process.cwd(), dist) }))
const index = readFileSync(join(dist, "index.html"), "utf8")
server.get("*", (context) => context.html(index))

const port = Number(process.env.PORT ?? 5173)
serve({ fetch: server.fetch, hostname: "127.0.0.1", port }, ({ port: listening }) => {
  console.log(`Listening on http://127.0.0.1:${listening}`)
})
