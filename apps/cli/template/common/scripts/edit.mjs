import { getRequestListener } from "@hono/node-server"
import { createServer as createHttpServer } from "node:http"
import { createServer } from "vite"

const http = createHttpServer()
const vite = await createServer({
  server: { middlewareMode: true, hmr: { server: http } },
  appType: "spa",
})

// Loaded on each request, so an edit of the backend shows without a restart.
const api = async (request, response) => {
  const { app } = await vite.ssrLoadModule("/server/app.ts")
  return getRequestListener(app.fetch)(request, response)
}

http.on("request", (request, response) => {
  if (request.url?.startsWith("/api")) {
    api(request, response).catch((error) => {
      console.error(error)
      response.statusCode = 500
      response.end()
    })
  } else {
    vite.middlewares(request, response)
  }
})

const port = Number(process.env.PORT ?? 5173)
http.listen(port, "127.0.0.1", () => {
  console.log(`Listening on http://127.0.0.1:${port}`)
})
