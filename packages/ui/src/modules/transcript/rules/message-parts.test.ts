import type { ImageRef } from "@ivin/contracts/transcript"
import { expect, test } from "vitest"
import { copiedHtml, copiedText, imageMarker, messageParts } from "./message-parts.ts"
import { pastedBlock } from "@ivin/contracts/pasted-text"
import { quotedBlock } from "@ivin/contracts/quoted-text"

const shot: ImageRef = { id: "a", number: 3, mediaType: "image/png" }

test("a marker of one of the message's images becomes that image, between text runs", () => {
  expect(messageParts("see [Image #3]\nthen", [shot])).toEqual([
    { type: "text", text: "see " },
    { type: "image", image: shot },
    { type: "text", text: "\nthen" },
  ])
})

test("a marker with no image stays text", () => {
  expect(messageParts("[Image #9] gone", [shot])).toEqual([
    { type: "text", text: "[Image #9]" },
    { type: "text", text: " gone" },
  ])
})

test("a marker is written as the agent reads it", () => {
  expect(imageMarker(12)).toBe("[Image #12]")
})

test("a pasted text is one part, and an image marker inside it stays text", () => {
  const text = `a [Image #3] ${pastedBlock("[Image #3]\nraw")} b`
  expect(messageParts(text, [shot])).toEqual([
    { type: "text", text: "a " },
    { type: "image", image: shot },
    { type: "text", text: " " },
    { type: "paste", text: "[Image #3]\nraw" },
    { type: "text", text: " b" },
  ])
})

test("the copied text keeps what the user wrote and its pasted text, without the image markers", () => {
  const text = `see [Image #3] this ${pastedBlock("raw\nlines")} done\n`
  expect(copiedText(text, [shot])).toBe("see  this raw\nlines done")
})

test("a quote is copied as quoted lines", () => {
  const quote = quotedBlock({ text: "one\ntwo", itemId: "m1", role: "assistant" })
  expect(copiedText(`${quote}\nwhy?`, [])).toBe("> one\n> two\nwhy?")
})

test("a marker with no image is copied as the text it is", () => {
  expect(copiedText("[Image #9] gone", [shot])).toBe("[Image #9] gone")
})

test("the copied HTML holds each image read where its marker was, its lines and its pasted texts, and leaves out an image not read", () => {
  const other: ImageRef = { id: "b", number: 4, mediaType: "image/jpeg" }
  const text = `<b>see</b> [Image #3]\n& [Image #4] ${pastedBlock("a <log>")}\n`
  expect(copiedHtml(text, [shot, other], new Map([["a", "AAA"]]))).toBe(
    '<div style="white-space: pre-wrap">&lt;b&gt;see&lt;/b&gt; <img src="data:image/png;base64,AAA" alt="[Image #3]"><br>&amp;  <pre>a &lt;log&gt;</pre></div>',
  )
})
