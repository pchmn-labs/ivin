import { expect, test } from "vitest"
import { frame, makeUnframer } from "./lsp-framing.ts"

test("a message framed then unframed in one chunk comes back as it was", () => {
  const unframe = makeUnframer()
  expect(unframe(frame('{"a":"é"}'))).toEqual(['{"a":"é"}'])
})

test("a message split across chunks, even inside its header or a character, is returned once whole", () => {
  const unframe = makeUnframer()
  const bytes = Buffer.concat([frame('{"a":"é"}'), frame('{"b":1}')])
  const found: string[] = []
  for (let at = 0; at < bytes.length; at += 3) found.push(...unframe(bytes.subarray(at, at + 3)))
  expect(found).toEqual(['{"a":"é"}', '{"b":1}'])
})
