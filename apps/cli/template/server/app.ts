import { Hono } from "hono"

export const app = new Hono()

app.get("/api/hello", (context) => context.json({ message: "Hello from the backend of __NAME__." }))
