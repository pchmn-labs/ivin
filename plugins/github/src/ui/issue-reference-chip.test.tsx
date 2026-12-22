import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { testUiHost } from "@ivin/ui/plugin-testing"
import { UiHostProvider } from "@ivin/plugin-api/ui"
import type { GithubReference, MethodFailure, UiHost } from "@ivin/plugin-api/ui"
import { IssueReferenceChip } from "./issue-reference-chip.tsx"

const reference: GithubReference = {
  url: "https://github.com/acme/widgets/issues/45",
  repo: "acme/widgets",
  number: 45,
  kind: "issue",
  state: "open",
  title: "Transcript ideas still to consider",
  excerpt: "Ideas noted while comparing transcripts.",
  author: "paul",
  updatedAt: 0,
  labels: [{ name: "needs-triage", color: "#fbca04" }],
  otherRepository: false,
}

type Answer = { readonly value: GithubReference | null } | MethodFailure

const mount = async (sessionId: string, answer: Answer, text = "#45") => {
  const call = vi.fn().mockResolvedValue(answer)
  const host: UiHost = { ...testUiHost, useCallMethod: () => call }
  await render(
    <UiHostProvider host={host}>
      <p data-testid="text">
        see <IssueReferenceChip text={text} sessionId={sessionId} fallback={text} />
      </p>
    </UiHostProvider>,
  )
  return call
}

test("a number the repository has becomes a chip that links to it and previews it on hover", async () => {
  const call = await mount("s1", { value: reference })
  const chip = page.getByRole("link", { name: "Issue #45" })
  await expect.element(chip).toHaveAttribute("href", reference.url)
  expect(call).toHaveBeenCalledWith("github.reference", { sessionId: "s1", number: 45 })
  await chip.hover()
  await expect.element(page.getByText("Transcript ideas still to consider")).toBeVisible()
})

test("a URL of another repository is looked up by URL and labelled with its repository", async () => {
  const call = await mount(
    "s4",
    { value: { ...reference, otherRepository: true } },
    "https://github.com/acme/widgets/issues/45",
  )
  await expect
    .element(page.getByRole("link", { name: "acme/widgets#45" }))
    .toHaveAttribute("href", reference.url)
  expect(call).toHaveBeenCalledWith("github.reference", {
    sessionId: "s4",
    url: "https://github.com/acme/widgets/issues/45",
  })
})

test("a number the repository does not have, or a failed lookup, stays as text", async () => {
  await mount("s2", { value: null })
  await expect.element(page.getByTestId("text")).toHaveTextContent("see #45")
  const failed = await mount("s3", { failure: "gh is not installed.", code: "failed" })
  await expect.poll(() => failed.mock.calls.length).toBe(1)
  expect(page.getByRole("link").elements()).toHaveLength(0)
})
