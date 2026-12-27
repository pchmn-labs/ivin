import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { activatePlugin, testUiHost } from "@ivin/ui/plugin-testing"
import { UiHostProvider } from "@ivin/plugin-api/ui"
import type { SlotProps } from "@ivin/plugin-api/ui"
import { activate } from "./ui.tsx"
import { focusConversation } from "./ui/conversation-focus.ts"
import { SessionConversationView } from "./ui/session-conversation-view.tsx"

const mount = async (
  item: SlotProps["transcript.message"]["item"],
  overrides: Partial<typeof testUiHost> = {},
) => {
  const Message = activatePlugin(activate, "messages")("transcript.message")
  const host = {
    ...testUiHost,
    ...overrides,
  }
  await render(
    <UiHostProvider host={host}>
      <Message item={item} sessionId="s1" />
    </UiHostProvider>,
  )
}

const base = { id: "i0", sessionId: "s1", position: 0, at: 0, steer: false }

test("an assistant message renders Markdown", async () => {
  await mount({
    ...base,
    type: "message",
    role: "assistant",
    text: "Some **bold** text\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |",
    images: [],
  })
  await expect.element(page.getByText("bold", { exact: true })).toBeVisible()
  expect(document.querySelector("strong + strong, p strong")?.textContent).toBe("bold")
  await expect.element(page.getByRole("listitem").first()).toHaveTextContent("one")
  await expect.element(page.getByRole("table")).toBeVisible()
})

test("a user message shows its images as thumbnails, and each marker in its text as the image's marker", async () => {
  await mount({
    ...base,
    type: "message",
    role: "user",
    text: "it fails here: [Image #2] see?",
    images: [{ id: "img-2", number: 2, mediaType: "image/png" }],
  })
  await expect.element(page.getByText("it fails here:", { exact: false })).toBeVisible()
  expect(page.getByRole("button", { name: "View image #2" }).elements()).toHaveLength(2)
  expect(document.body.textContent).not.toContain("[Image #2]")
})

const exchanged = (overrides: Partial<SlotProps["transcript.sessionExchange"]> = {}) => ({
  sessionId: "s1",
  peer: { sessionId: "s2", title: "Tab bar" },
  messages: [
    { id: "m1", at: 0, direction: "sent" as const, text: "Is it done?", line: "Is it done?" },
    { id: "m2", at: 1, direction: "received" as const, text: "**Yes**, it is", line: "Yes, it is" },
  ],
  continues: false,
  litId: null,
  open: false,
  onOpenChange: () => {},
  ...overrides,
})

const mountExchange = async (
  props: SlotProps["transcript.sessionExchange"],
  overrides: Partial<typeof testUiHost> = {},
) => {
  const Exchange = activatePlugin(activate, "messages")("transcript.sessionExchange")
  await render(
    <UiHostProvider host={{ ...testUiHost, ...overrides }}>
      <Exchange {...props} />
    </UiHostProvider>,
  )
}

test("an exchange names the other session by its current title, and Details opens the conversation without unfolding it", async () => {
  const opened: unknown[] = []
  const toggled: boolean[] = []
  await mountExchange(exchanged({ onOpenChange: (open) => void toggled.push(open) }), {
    useSessions: () => [{ id: "s2", title: "Refactor the tab bar" }] as never,
    useOpenView: () => async (_sessionId, view, params) => void opened.push({ view, params }),
  })

  await page.getByRole("button", { name: "Details" }).click()
  expect(opened).toEqual([{ view: "messages/session-conversation", params: { peerId: "s2" } }])
  expect(toggled).toEqual([])

  await page.getByRole("button", { name: /Refactor the tab bar/ }).click()
  expect(toggled).toEqual([true])
})

test("a conversation that could not open says so under the exchange", async () => {
  await mountExchange(exchanged({ open: true }), {
    useOpenView: () => async () => ({ text: "This session no longer exists.", retryable: false }),
  })
  await page.getByRole("button", { name: "Yes, it is" }).click()
  await expect.element(page.getByText("This session no longer exists.")).toBeVisible()
})

test("trying again to open the conversation at a message keeps the message", async () => {
  let opens = 0
  await mountExchange(exchanged({ open: true }), {
    useOpenView: () => async () =>
      opens++ === 0 ? { text: "It did not open.", retryable: true } : undefined,
  })
  await page.getByRole("button", { name: "Yes, it is" }).click()
  await page.getByRole("button", { name: "Retry" }).click()
  await expect.poll(() => opens).toBe(2)

  await mountConversation({
    useSessionConversation: () => ({
      messages: exchanged().messages,
      failure: null,
      retry: () => {},
    }),
  })
  expect(document.querySelector("[data-target]")?.getAttribute("data-message")).toBe("m2")
})

const conversation = (overrides: Partial<typeof testUiHost>) => (
  <UiHostProvider host={{ ...testUiHost, ...overrides }}>
    <div data-testid="scroller" style={{ height: 300, overflowY: "auto" }}>
      <SessionConversationView
        sessionId="s1"
        params={{ peerId: "s2" }}
        placement="subView"
        close={() => {}}
      />
    </div>
  </UiHostProvider>
)
const mountConversation = (overrides: Partial<typeof testUiHost>) => render(conversation(overrides))

test("a message clicked before the conversation lists it comes into view once listed, and later ones do not move the view", async () => {
  const listing = (count: number) => ({
    useSessionConversation: () => ({
      messages: Array.from({ length: count }, (_, index) => ({
        id: `n${index}`,
        at: index,
        direction: "received" as const,
        text: `message ${index}`,
        line: `message ${index}`,
      })),
      failure: null,
      retry: () => {},
    }),
  })
  focusConversation(
    "s1",
    { id: "s2", title: "Tab bar" },
    { startId: "n0", size: 21, messageId: "n20" },
  )
  const screen = await mountConversation(listing(20))
  const view = page.getByTestId("scroller").element()
  expect(view.scrollTop).toBeLessThan(50)

  await screen.rerender(conversation(listing(30)))
  await expect.element(page.getByText("message 20", { exact: true })).toBeInViewport()

  view.scrollTop = 0
  await screen.rerender(conversation(listing(31)))
  await expect.element(page.getByText("message 30", { exact: true })).toBeInTheDocument()
  expect(view.scrollTop).toBe(0)
})

test("the conversation shows whole messages, a passed-on file as its tile, and a time brings the transcript to its message", async () => {
  const jumps: unknown[] = []
  const text = 'See <attached-file bytes="12">/tmp/a/report.pdf</attached-file> first'
  await mountConversation({
    useSessionConversation: () => ({
      messages: [
        ...exchanged().messages,
        { id: "m3", at: 2, direction: "received", text, line: "See report.pdf first" },
      ],
      failure: null,
      retry: () => {},
    }),
    useJumpToItem: () => async (sessionId, id) => void jumps.push([sessionId, id]),
  })
  await expect.element(page.getByText("Yes", { exact: true })).toBeVisible()
  expect(document.body.textContent).not.toContain("<attached-file")

  await page
    .getByRole("button", { name: /^\d+:\d+/ })
    .nth(1)
    .click()
  expect(jumps).toEqual([["s1", "m2"]])
})

test("a conversation that fails to load offers to try again", async () => {
  let retries = 0
  await mountConversation({
    useSessionConversation: () => ({
      messages: undefined,
      failure: { text: "The conversation could not be loaded. Try again.", retryable: true },
      retry: () => void retries++,
    }),
  })
  await page.getByRole("button", { name: "Retry" }).click()
  expect(retries).toBe(1)
})

const worktree = {
  ...base,
  type: "working_folder" as const,
  path: "/repo/.worktrees/feat-login",
  inWorktree: true,
  branch: "feat/login",
  cause: "creation" as const,
}

test("a new worktree names its branch, and its folder once unfolded", async () => {
  await mount({ ...worktree, worktreesIgnored: true })
  await expect.element(page.getByText("Started in a new worktree on")).toBeVisible()
  await expect.element(page.getByText("feat/login")).toBeVisible()
  expect(page.getByText("/repo/.worktrees/feat-login").query()).toBeNull()
  await page.getByText("Started in a new worktree on").click()
  await expect.element(page.getByText("/repo/.worktrees/feat-login")).toBeVisible()
  expect(page.getByText(/not ignored by git/).query()).toBeNull()
})

test("a new worktree under a .worktrees/ that git does not ignore says what to add", async () => {
  await mount({ ...worktree, worktreesIgnored: false })
  const note = page.getByText(/not ignored by git/)
  await expect.element(note).toBeVisible()
  expect(note.element().textContent).toContain("Add .worktrees/ to .gitignore")
})

const compaction = { ...base, type: "compaction" as const, auto: false, reason: null }

test("a compaction that ran shows the tokens before and after", async () => {
  await mount({
    ...compaction,
    status: "completed",
    beforeTokens: 29583,
    afterTokens: 8895,
  })
  await expect.element(page.getByText(/Conversation compacted/)).toBeVisible()
  await expect.element(page.getByText("29.6k")).toBeVisible()
  await expect.element(page.getByText("8.9k")).toBeVisible()
})

test("the answer to /usage shows a meter for each limit", async () => {
  await mount({
    ...base,
    type: "message",
    role: "assistant",
    text: "Current session: 9% used · resets Dec 2 at 2:29pm (Europe/Paris)\nCurrent week (Fable): 0% used · resets Dec 6 at 10pm (Europe/Paris)",
    images: [],
  })
  await expect.element(page.getByRole("meter", { name: "Current session" })).toBeVisible()
  await expect.element(page.getByRole("meter", { name: "Current week · Fable" })).toBeVisible()
  await expect.element(page.getByText("Resets Dec 2 at 2:29pm")).toBeVisible()
})

test("Antigravity's answer to /usage shows a meter for each limit", async () => {
  await mount({
    ...base,
    type: "message",
    role: "assistant",
    text: "### Session\n- Context: 0 / 1048576 tokens (0%)\n- Total tokens: 0\n\n### Quota\n- **Gemini Models**\n  - Weekly Limit Remaining: 82%\n  - Five Hour Limit Remaining: 29%",
    images: [],
  })
  await expect
    .element(page.getByRole("meter", { name: "Five hour · Gemini" }))
    .toHaveAttribute("value", "71")
})

test("the detail of /usage opens on a table for each list of the agent", async () => {
  await mount({
    ...base,
    type: "message",
    role: "assistant",
    text: "Current session: 9% used\nCurrent week: 27% used\nLast 24h · 3 requests\n  95%  Check which models your subagents use\nTop skills: /implement 9%, /code-review 6%",
    images: [],
  })
  await page.getByText("What's contributing to your usage?").click()
  await expect.element(page.getByRole("table")).toBeVisible()
  await expect.element(page.getByRole("cell", { name: "/implement" })).toBeVisible()
  await expect
    .element(page.getByRole("listitem"))
    .toHaveTextContent("95% Check which models your subagents use")
})

test("a line of the /usage detail shows as text, whatever Markdown it holds", async () => {
  await mount({
    ...base,
    type: "message",
    role: "assistant",
    text: "Current session: 9% used\nCurrent week: 27% used\nLast 24h · 3 requests\n  5%  # Not a heading",
    images: [],
  })
  await page.getByText("What's contributing to your usage?").click()
  await expect.element(page.getByRole("listitem")).toHaveTextContent("5% # Not a heading")
  expect(page.getByRole("heading").elements()).toHaveLength(0)
})
