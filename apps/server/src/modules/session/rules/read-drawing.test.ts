import { type Drawing, DRAWING_LIMITS } from "@ivin/contracts/drawing"
import { expect, test } from "vitest"
import { readDrawing } from "./read-drawing.ts"

const read = (html: string, title = "Jobs") =>
  (readDrawing(title, html) as { drawing: Drawing }).drawing.html
const refusal = (html: string, title = "Jobs") =>
  (readDrawing(title, html) as { problem: string }).problem

test("a whole document keeps its styles, its body's attributes and its SVG", () => {
  const html = read(
    `<!doctype html><html lang="fr"><head><title>x</title><style>p > b{color:red}</style></head><body class="dark"><svg viewBox="0 0 9 9"><defs><marker id="m"></marker></defs><use href="#m"/></svg><img src="data:image/png;base64,AA"></body></html>`,
  )
  expect(html).toContain('<html lang="fr">')
  expect(html).toContain("p > b{color:red}")
  expect(html).toContain('<body class="dark"><svg viewBox="0 0 9 9">')
  expect(html).toContain('<use href="#m">')
})

test.each([
  ["<script>alert(1)</script>", /script/],
  ['<b onclick="alert(1)">x</b>', /onclick/],
  ['<meta http-equiv="refresh" content="0;url=https://a.test">', /a\.test/],
  ['<base href="https://a.test">', /a\.test/],
  ['<link rel="dns-prefetch" href="https://a.test">', /a\.test/],
  ['<a href="https://a.test">x</a>', /a\.test/],
  ['<svg><a xlink:href="https://a.test"><text>x</text></a></svg>', /a\.test/],
  ['<svg><a><set attributeName="href" to="https://a.test"/><text>x</text></a></svg>', /a\.test/],
  ['<svg><image href="https://a.test/i.png"/></svg>', /a\.test/],
  ['<map><area href="https://a.test"></map>', /a\.test/],
  ['<iframe src="https://a.test"></iframe>', /a\.test/],
  ['<iframe srcdoc="<a href=https://a.test>"></iframe>', /a\.test/],
  ['<object data="https://a.test"></object>', /a\.test/],
  ['<template><a href="https://a.test">x</a></template>', /a\.test/],
  ['<noscript><a href="https://a.test">x</a></noscript>', /a\.test/],
  ['<form action="https://a.test"><button>x</button></form>', /<form/],
  ['<button formaction="https://a.test">x</button>', /a\.test/],
])("%s loses what could run, load or navigate", (html, danger) => {
  expect(read(`<p>kept</p>${html}`)).toContain("kept")
  expect(read(`<p>kept</p>${html}`)).not.toMatch(danger)
})

test("markup that turns into a refresh or a link once written out loses them", () => {
  const html = read(
    `<p>kept</p><math><mtext><table><mglyph><style><meta http-equiv="refresh" content="0;url=https://a.test"><a href="https://a.test">x</a></style></mglyph></table></mtext></math>`,
  )
  expect(html).toContain("kept")
  expect(html).not.toMatch(/<meta|href=/)
})

const nestedUses = Array.from(
  { length: 9 },
  (_, i) => `<g id="g${i + 1}">${`<use href="#g${i}"/>`.repeat(10)}</g>`,
).join("")

test.each([
  ["nested <use>", `<svg><g id="g0"><rect/></g>${nestedUses}</svg>`],
  [
    "tags copied into each paragraph",
    `<p>${Array.from({ length: 3000 }, (_, i) => `<b a${i}>`).join("")}${"<p>x".repeat(3000)}`,
  ],
  ["deep nesting", "<div>".repeat(10_000)],
])("%s is refused quickly", (_name, html) => {
  const start = performance.now()
  expect(refusal(html)).toContain("too complex")
  expect(performance.now() - start).toBeLessThan(1000)
})

test("a <use> that names itself or a shape used many times is kept", () => {
  expect(read(`<svg><g id="a"><use href="#a"/></g><use href="#a"/></svg>`)).toContain("<use")
})

test("an empty or too large drawing is refused with the reason", () => {
  expect(refusal("  ")).toContain("draws nothing")
  expect(refusal("<style>p{color:red}</style><script>draw()</script>")).toContain("draws nothing")
  expect(refusal("x".repeat(DRAWING_LIMITS.html + 1))).toContain("200001 characters")
  expect(refusal("<p>x</p>", " ")).toContain("title is empty")
})
