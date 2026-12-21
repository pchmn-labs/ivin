import { expect, test } from "vitest"
import { sanitizeHTML } from "./sanitize-html.ts"

test("keeps what a hover shows", () => {
  const html =
    '<p>Use <code>x</code> <em>now</em></p><pre><code class="language-ts"><span class="tok-keyword">const</span> a<br></code></pre><a href="https://example.com/a" title="t">link</a><ul><li>one</li></ul>'
  expect(sanitizeHTML(html)).toBe(html)
})

test.each([
  ['<a href="javascript:alert(1)">x</a>', "<a>x</a>"],
  ['<a href="jav&#9;ascript:alert(1)">x</a>', "<a>x</a>"],
  ['<a href="data:text/html,<script>alert(1)</script>">x</a>', "<a>x</a>"],
  ['<a href="/relative">x</a>', "<a>x</a>"],
  ['<svg><a href="javascript:alert(1)"><text>x</text></a></svg>', ""],
  ['<svg><a xlink:href="javascript:alert(1)">x</a></svg>', ""],
  ['<img src="x" onerror="alert(1)">', ""],
  ['<p onclick="alert(1)" style="x" id="a">x</p>', "<p>x</p>"],
  ["<script>alert(1)</script><p>x</p>", "<p>x</p>"],
  ['<form action="https://evil"><button>go</button></form>', "go"],
  ['<iframe src="https://evil"></iframe>', ""],
])("removes %s", (input, expected) => {
  expect(sanitizeHTML(input)).toBe(expected)
})
