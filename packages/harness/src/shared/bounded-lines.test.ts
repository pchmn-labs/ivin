import { Readable } from "node:stream"
import { expect, test } from "vitest"
import { boundedLines } from "./bounded-lines.ts"

const read = async (chunks: string[], maxBytes: number) => {
  const out: unknown[] = []
  const lines = Readable.from(chunks.map((c) => Buffer.from(c))).pipe(boundedLines(maxBytes))
  for await (const line of lines) out.push(line)
  return out
}

test("a line over the limit is dropped, however the chunks cut it, and the lines around it are kept", async () => {
  const long = "x".repeat(50)
  expect(await read(["a\nb", `b\r\n${long.slice(0, 20)}`, `${long.slice(20)}\nc`], 10)).toEqual([
    "a",
    "bb",
    { tooLong: 50, head: long.slice(0, 20) },
    "c",
  ])
})
