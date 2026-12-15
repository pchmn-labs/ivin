import { expect, test } from "vitest"
import { pendingText, withRelaunchMessage } from "./draft.ts"

const draft = (text: string) => ({ text, images: [] })

test("the message of a failed relaunch comes back only into an empty draft", () => {
  expect(withRelaunchMessage(draft(""), { message: "fix it" })).toEqual(draft("fix it"))
  const typed = draft("typed")
  expect(withRelaunchMessage(typed, { message: "fix it" })).toBe(typed)
})

test("a pending message shows its text, or its image markers when it has none", () => {
  expect(pendingText({ id: "m1", text: "hi", images: [] })).toBe("hi")
  expect(
    pendingText({
      id: "m2",
      text: "",
      images: [
        { id: "a", number: 1, mediaType: "image/png" },
        { id: "b", number: 2, mediaType: "image/png" },
      ],
    }),
  ).toBe("[Image #1] [Image #2]")
})

test("a pending message shows a pasted text as a label, even one that holds a closing tag", () => {
  const inner = "a\n</pasted-text>\nb"
  const text = `why ${`<pasted-text chars="${inner.length}">\n${inner}\n</pasted-text>`} now`
  expect(pendingText({ id: "m3", text, images: [] })).toBe("why [Pasted text] now")
  expect(pendingText({ id: "m4", text: '<pasted-text chars="3">\nab', images: [] })).toBe(
    '<pasted-text chars="3">\nab',
  )
})

test("a pending message shows an attached file by its name", () => {
  const text = 'read <attached-file bytes="9">/files/s1/a/report.pdf</attached-file> now'
  expect(pendingText({ id: "m5", text, images: [] })).toBe("read [report.pdf] now")
})
