import { expect, test } from "vitest"
import { envFiles } from "./local-files.ts"

test("keeps the ignored files whose name starts with .env, at any depth", () => {
  expect(
    envFiles([".env", "apps/server/.env.local", "notes.env", "dist/", ".envrc", ".env-cache/"]),
  ).toEqual([".env", "apps/server/.env.local", ".envrc"])
})
