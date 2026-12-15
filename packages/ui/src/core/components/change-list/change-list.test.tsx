import { RegistryProvider } from "@effect/atom-react"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { isMac } from "../../../modules/keybinding/adapters/platform.ts"
import {
  defaultKeybindingsAtom,
  type DefaultKeybinding,
} from "../../../modules/keybinding/atoms/keybindings.ts"
import { ChangeList, type ChangeGroup, type ChangeListItem } from "./change-list.tsx"

const item = (
  id: string,
  status: ChangeListItem["status"],
  added: number | null = 1,
  deleted: number | null = 0,
): ChangeListItem => {
  const slash = id.lastIndexOf("/")
  return {
    id,
    name: id.slice(slash + 1),
    folder: slash < 0 ? "" : id.slice(0, slash),
    status,
    added,
    deleted,
  }
}

const groups = (actions: {
  onDiscard?: (id: string) => void
  onDiscardAll?: () => void
}): ReadonlyArray<ChangeGroup> => [
  {
    id: "uncommitted",
    heading: "Uncommitted",
    label: "Uncommitted changes",
    items: [item("a.ts", "modified", 2, 1), item("notes.md", "untracked", null, null)],
    ...(actions.onDiscard && { onDiscard: actions.onDiscard, discardCommand: "changes.discard" }),
    ...(actions.onDiscardAll && {
      discardAll: {
        label: "Discard all uncommitted changes",
        onDiscard: actions.onDiscardAll,
        command: "changes.discardAll",
      },
    }),
  },
  {
    id: "committed",
    heading: "Committed",
    label: "Committed changes",
    items: [item("src/b.ts", "deleted", 0, 4)],
  },
]

const mount = (
  props: Partial<Parameters<typeof ChangeList>[0]> = {},
  keybindings: ReadonlyArray<DefaultKeybinding> = [],
) =>
  render(
    <RegistryProvider initialValues={[[defaultKeybindingsAtom, keybindings]]}>
      <ChangeList
        label="Changes"
        groups={groups({})}
        selected={null}
        onOpen={() => {}}
        {...props}
      />
    </RegistryProvider>,
  )

const row = (name: string) =>
  page.getByRole("button", {
    name: new RegExp(`^(modified|added|deleted|renamed|untracked) ${name}`),
  })
const widened = () => document.querySelector<HTMLElement>(".iv-change-list__widened")
const heading = (name: string) => page.getByRole("button", { name: new RegExp(`^${name} \\d`) })

test("one tab stop moves through the headings and rows of every group, and Enter opens a row", async () => {
  const onOpen = vi.fn()
  await mount({ onOpen, selected: { groupId: "committed", id: "src/b.ts" } })
  await userEvent.keyboard("{Tab}")
  await expect.element(row("b.ts")).toHaveFocus()
  await userEvent.keyboard("{ArrowUp}")
  await expect.element(heading("Committed")).toHaveFocus()
  await userEvent.keyboard("{ArrowUp}")
  await expect.element(row("notes.md")).toHaveFocus()
  await userEvent.keyboard("{Home}{ArrowDown}{Enter}")
  expect(onOpen).toHaveBeenCalledWith({ groupId: "uncommitted", id: "a.ts" })
})

test("Left folds a heading, or goes from a row to its heading, and Right unfolds it", async () => {
  await mount()
  await userEvent.keyboard("{Tab}{ArrowDown}{ArrowLeft}")
  await expect.element(heading("Uncommitted")).toHaveFocus()
  await userEvent.keyboard("{ArrowLeft}")
  await expect.element(heading("Uncommitted")).toHaveAttribute("aria-expanded", "false")
  await expect.element(row("a.ts")).not.toBeInTheDocument()
  await userEvent.keyboard("{ArrowDown}")
  await expect.element(heading("Committed")).toHaveFocus()
  await userEvent.keyboard("{ArrowUp}{ArrowRight}")
  await expect.element(row("a.ts")).toBeVisible()
})

test("the Discard buttons stay out of the Tab order, the focused row is reported, and only a group that can discard offers it", async () => {
  const onDiscard = vi.fn()
  const onDiscardAll = vi.fn()
  const onFocusRow = vi.fn()
  await mount({ groups: groups({ onDiscard, onDiscardAll }), onFocusRow })
  await userEvent.keyboard("{Tab}{ArrowDown}")
  expect(onFocusRow).toHaveBeenLastCalledWith({ groupId: "uncommitted", id: "a.ts" })
  await userEvent.keyboard("{Tab}")
  await expect.element(row("a.ts")).not.toHaveFocus()
  expect(onFocusRow).toHaveBeenLastCalledWith(null)

  await page.getByRole("button", { name: "Discard all uncommitted changes" }).click()
  expect(onDiscardAll).toHaveBeenCalledOnce()
  await row("a.ts").hover()
  await page.getByRole("button", { name: "Discard the changes to a.ts" }).click()
  expect(onDiscard).toHaveBeenCalledWith("a.ts")
  await row("b.ts").hover()
  await expect
    .element(page.getByRole("button", { name: "Discard the changes to b.ts" }))
    .not.toBeInTheDocument()
})

test("each row shows its status letter, name, folder and counts", async () => {
  await mount()
  await expect.element(row("a.ts")).toHaveTextContent("Mmodifieda.ts+2−1")
  await expect.element(row("b.ts")).toHaveTextContent("Ddeletedb.tssrc−4")
  await expect.element(heading("Uncommitted")).toHaveTextContent("Uncommitted 2")
})

const discardKeys = (one: string, all: string): ReadonlyArray<DefaultKeybinding> => [
  { key: one, command: "changes.discard", when: "changes", pluginId: "changes" },
  { key: all, command: "changes.discardAll", when: "changes", pluginId: "changes" },
]

test("a focused row and heading tell screen readers their Discard key, and each Discard tooltip shows it", async () => {
  const mac = isMac()
  await mount(
    { groups: groups({ onDiscard: () => {}, onDiscardAll: () => {} }) },
    discardKeys("backspace", "mod+backspace"),
  )
  await expect.element(row("a.ts")).toHaveAttribute("aria-keyshortcuts", "Backspace")
  await expect
    .element(heading("Uncommitted"))
    .toHaveAttribute("aria-keyshortcuts", mac ? "Meta+Backspace" : "Control+Backspace")
  expect(row("b.ts").element().hasAttribute("aria-keyshortcuts")).toBe(false)
  expect(heading("Committed").element().hasAttribute("aria-keyshortcuts")).toBe(false)

  await row("a.ts").hover()
  await page.getByRole("button", { name: "Discard the changes to a.ts" }).hover()
  const tooltip = page.getByText("Discard changes…")
  await expect.element(tooltip).toBeVisible()
  expect(document.querySelector(".iv-tooltip kbd")?.textContent).toBe(mac ? "⌫" : "Backspace")

  await page.getByRole("button", { name: "Discard all uncommitted changes" }).hover()
  await expect
    .poll(() => [...document.querySelectorAll(".iv-tooltip kbd")].map((kbd) => kbd.textContent))
    .toContain(mac ? "⌘⌫" : "Ctrl+Backspace")
})

test("the Discard keys shown follow the keybindings", async () => {
  await mount({ groups: groups({ onDiscard: () => {} }) }, discardKeys("delete", "mod+delete"))
  await expect.element(row("a.ts")).toHaveAttribute("aria-keyshortcuts", "Delete")
})

test("a hover widens a row with a title, and its copy keeps the counts and Discard", async () => {
  const onDiscard = vi.fn()
  await mount({
    groups: [
      {
        id: "uncommitted",
        heading: "Uncommitted",
        label: "Uncommitted changes",
        items: [{ ...item("src/rpc/b.ts", "renamed", 3, 1), title: "Renamed from src/a.ts" }],
        onDiscard,
        discardCommand: "changes.discard",
      },
    ],
  })
  await row("b.ts").hover()
  await expect.poll(widened).not.toBeNull()
  expect(widened()!.textContent).toContain("+3−1")
  expect(widened()!.textContent).toContain("Renamed from src/a.ts")
  await userEvent.click(widened()!.querySelector("button")!)
  expect(onDiscard).toHaveBeenCalledWith("src/rpc/b.ts")
})

test("a row whose name and folder fit and that has no title does not widen", async () => {
  await mount()
  await row("a.ts").hover()
  await new Promise((resolve) => setTimeout(resolve, 600))
  expect(widened()).toBeNull()
})

test("a row's title describes it, a click on its widened copy focuses it, and keyboard focus does not widen it", async () => {
  const onOpen = vi.fn()
  await mount({
    onOpen,
    groups: [
      {
        id: "uncommitted",
        heading: "Uncommitted",
        label: "Uncommitted changes",
        items: [{ ...item("src/b.ts", "renamed"), title: "Renamed from a.ts" }],
      },
    ],
  })
  await expect.element(row("b.ts")).toHaveAccessibleDescription("Renamed from a.ts")
  await userEvent.keyboard("{Tab}{ArrowDown}")
  await expect.element(row("b.ts")).toHaveFocus()
  await new Promise((resolve) => setTimeout(resolve, 600))
  expect(widened()).toBeNull()
  await userEvent.keyboard("{ArrowUp}")
  await row("b.ts").hover()
  await expect.poll(widened).not.toBeNull()
  await userEvent.click(widened()!.querySelector(".iv-change-list__main")!)
  await expect.element(row("b.ts")).toHaveFocus()
  expect(onOpen).toHaveBeenCalledWith({ groupId: "uncommitted", id: "src/b.ts" })
})
