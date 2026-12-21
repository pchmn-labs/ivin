import { expect, test } from "vitest"
import { missingParts, type Stream } from "./stream.ts"

const stream: Stream = { label: "s3", steps: 2, deltas: 2, paceMs: 20, id: 7 }
const stored = String.raw`{"text":"see w7-0-0 w7-0-1\n\n"} {"output":"r7-0"} {"text":"see w7-1-0 w7-1-1 "} {"output":"r7-1"} {"text":"BENCH DONE s3 7"}`

test("a transcript that holds every word and tool result misses nothing", () => {
  expect(missingParts(stream, stored)).toEqual([])
})

test("a lost part of a block, tool result or last message is named", () => {
  expect(missingParts(stream, stored.replace("w7-1-0 ", ""))).toEqual(["w7-1-0"])
  expect(missingParts(stream, stored.replace("r7-0", ""))).toEqual(["r7-0"])
  expect(missingParts(stream, stored.replace("BENCH DONE s3 7", ""))).toEqual(["BENCH DONE s3 7"])
})
