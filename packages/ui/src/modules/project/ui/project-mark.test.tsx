import { expect, test } from "vitest"
import { render } from "vitest-browser-react"
import { ProjectLetter } from "./project-mark.tsx"

test.each([
  ["ivin", "I"],
  ["👩‍💻tools", "👩‍💻"],
  ["éclair", "É"],
])("the letter of %s is its whole first character", async (name, letter) => {
  const { container } = await render(
    <ProjectLetter project={{ name, path: `/p/${name}` }} size={16} />,
  )
  expect(container.textContent).toBe(letter)
})
