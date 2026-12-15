import { defaultSettings } from "@ivin/contracts/setting"
import { DateTime } from "effect"
import { afterEach, expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { mountApp } from "./test-app.tsx"

afterEach(() => document.getElementById("root")?.remove())

let picks = 0

const mount = async (layout: "rail" | "strip" = "strip") => {
  picks = 0
  const server = makeFakeServer({
    project: { path: "/dev/ivin", name: "ivin", lastOpenedAt: DateTime.makeUnsafe(0) },
  })
  server.setUserSettings({ settings: { ...defaultSettings, sidebar: { layout } }, problem: null })
  Object.defineProperty(window, "ivin", {
    configurable: true,
    value: {
      pickImage: () => {
        picks += 1
        return Promise.resolve("/Users/me/logo.png")
      },
    },
  })
  await mountApp(server)
  await expect.element(page.getByTestId("project-name")).toHaveTextContent("ivin")
  // The window draws the strip until the settings arrive.
  if (layout === "rail")
    await expect.element(page.getByRole("navigation", { name: "Projects" })).toBeVisible()
  return server
}

const openPickerFromMenu = async () => {
  await page.getByRole("button", { name: "Project actions" }).click()
  await page.getByRole("menuitem", { name: "Change icon…" }).click()
  return page.getByRole("dialog", { name: "Icon of ivin" })
}

test("the project menu opens the picker, and a pick is saved on the project", async () => {
  const server = await mount()
  const picker = await openPickerFromMenu()

  await picker.getByRole("radio", { name: "Ochre" }).click()
  await expect.element(picker.getByRole("radio", { name: "Ochre" })).toBeChecked()
  await picker.getByRole("radio", { name: "Creature 5" }).click()

  expect(server.callsOf("project.setIcon")).toBe(2)
  await expect.element(picker.getByRole("radio", { name: "Creature 5" })).toBeChecked()
  await expect.element(picker.getByRole("radio", { name: "Creature 1" })).not.toBeChecked()
})

test("Reset is off until the user changes the icon, then brings the name's icon back", async () => {
  await mount()
  const picker = await openPickerFromMenu()
  const reset = picker.getByRole("button", { name: "Reset" })
  await expect.element(reset).toBeDisabled()

  await picker.getByRole("radio", { name: "Teal" }).click()
  await expect.element(reset).toBeEnabled()
  await reset.click()
  await expect.element(reset).toBeDisabled()
})

test("after a Reset the Tab key still enters the creatures", async () => {
  await mount()
  let picker = await openPickerFromMenu()
  await picker.getByRole("radio", { name: "Creature 5" }).click()
  await userEvent.keyboard("{Escape}")
  picker = await openPickerFromMenu()
  await picker.getByRole("button", { name: "Reset" }).click()
  await expect.element(picker.getByRole("button", { name: "Reset" })).toBeDisabled()

  const creatures = picker.getByRole("radiogroup", { name: "Creature" }).getByRole("radio")
  const tabbable = creatures.elements().filter((cell) => cell.tabIndex === 0)
  expect(tabbable).toHaveLength(1)
})

test("the Letter tab only shows the letter, which a second click picks", async () => {
  const server = await mount()
  const picker = await openPickerFromMenu()

  await picker.getByRole("button", { name: "Letter" }).click()
  const letter = picker.getByRole("radio", { name: "The first letter of ivin" })
  await expect.element(letter).not.toBeChecked()
  expect(server.callsOf("project.setIcon")).toBe(0)

  await letter.click()
  await expect.element(letter).toBeChecked()
})

test("a hue picked on a tab of something not shown only tints its choices", async () => {
  const server = await mount()
  const picker = await openPickerFromMenu()

  await picker.getByRole("button", { name: "Letter" }).click()
  await picker.getByRole("radio", { name: "Teal" }).click()

  await expect.element(picker.getByRole("radio", { name: "Teal" })).toBeChecked()
  expect(server.callsOf("project.setIcon")).toBe(0)
})

test("a chosen image is kept, and picked again from the Image tab without asking for a file", async () => {
  await mount()
  const picker = await openPickerFromMenu()

  await picker.getByRole("button", { name: "Image" }).click()
  expect(picks).toBe(0)
  await picker.getByRole("button", { name: "Choose image…" }).click()
  await expect.element(picker.getByRole("radio", { name: "Your image" })).toBeChecked()

  await picker.getByRole("button", { name: "Creature", exact: true }).click()
  await picker.getByRole("radio", { name: "Creature 1" }).click()
  await expect.element(picker.getByRole("radio", { name: "Creature 1" })).toBeChecked()
  await picker.getByRole("button", { name: "Image" }).click()
  await expect.element(picker.getByRole("radio", { name: "Your image" })).not.toBeChecked()
  await picker.getByRole("radio", { name: "Your image" }).click()

  await expect.element(picker.getByRole("radio", { name: "Your image" })).toBeChecked()
  expect(picks).toBe(1)
})

test("a refused image shows why inside the picker and keeps the icon", async () => {
  const server = await mount()
  const picker = await openPickerFromMenu()
  server.failNextCall("project.setIcon")

  await picker.getByRole("button", { name: "Image" }).click()
  await picker.getByRole("button", { name: "Choose image…" }).click()

  await expect.element(picker.getByRole("alert")).toBeVisible()
  await picker.getByRole("button", { name: "Creature", exact: true }).click()
  await expect.element(picker.getByRole("radio", { name: "Creature 1" })).toBeChecked()
})

test("Escape closes the picker and gives the focus back to the menu's button", async () => {
  await mount()
  await openPickerFromMenu()

  await userEvent.keyboard("{Escape}")

  await expect.element(page.getByRole("dialog", { name: "Icon of ivin" })).not.toBeInTheDocument()
  await expect.element(page.getByRole("button", { name: "Project actions" })).toHaveFocus()
})

test.each(["rail", "strip"] as const)(
  "a right click on the project in the %s opens the picker on it",
  async (layout) => {
    await mount(layout)

    await page.getByRole("button", { name: "ivin", exact: true }).click({ button: "right" })
    await page.getByRole("menuitem", { name: "Change icon…" }).click()

    await expect.element(page.getByRole("dialog", { name: "Icon of ivin" })).toBeVisible()
  },
)
