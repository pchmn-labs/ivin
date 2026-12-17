import { expect, test } from "vitest"
import { followed } from "./app-logs.ts"

const print = (events: Parameters<typeof followed>[1][]) => {
  let printed: string | null = null
  let out = ""
  for (const event of events) {
    const next = followed(printed, event)
    out += next.write
    printed = next.printed
  }
  return { out, printed }
}

test("data is printed as it comes", () => {
  expect(
    print([
      { _tag: "reset", data: "a\n" },
      { _tag: "data", data: "b\n" },
    ]).out,
  ).toBe("a\nb\n")
})

test("a reset after the server trimmed its buffer prints only what follows the printed tail", () => {
  const lines = Array.from({ length: 6000 }, (_, i) => `line ${i}\n`)
  const first = lines.slice(0, 5000).join("")
  const trimmed = lines.slice(1000, 6000).join("")
  const { out } = print([
    { _tag: "reset", data: first },
    { _tag: "reset", data: trimmed },
  ])

  expect(out).toBe(lines.join(""))
})

test("a reset that shares nothing with what was printed is a new run", () => {
  expect(
    print([
      { _tag: "reset", data: "old run\n" },
      { _tag: "reset", data: "" },
      { _tag: "data", data: "new run\n" },
    ]).out,
  ).toBe("old run\n\n--- new run ---\nnew run\n")
})

test("what is kept of the printed text stays bounded", () => {
  const chunk = "x".repeat(10_000)
  const { printed } = print(
    Array.from({ length: 50 }, () => ({ _tag: "data", data: chunk }) as const),
  )

  expect(printed!.length).toBe(64 * 1024)
})
