import { builtinThemes } from "@ivin/contracts/builtin-themes"
import { defaultSettings } from "@ivin/contracts/setting"
import { themeSchemes, type UserTheme } from "@ivin/contracts/theme"
import { themeTokens } from "@ivin/contracts/theme-colors"
import { afterEach, expect, test } from "vitest"
import { page } from "vitest/browser"
import { watchTheme } from "../core/theme/theme-style.ts"
import { mountApp, openSection } from "./settings-test-helpers.tsx"

const ground = () => getComputedStyle(document.documentElement).getPropertyValue("--iv-bg").trim()
const scheme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
const label = scheme === "dark" ? "Dark theme" : "Light theme"
const forest = builtinThemes.forest[scheme]!.background

const mine = (background: string): UserTheme => ({
  _tag: "valid",
  id: "mine",
  theme: {
    formatVersion: 1,
    name: "Mine",
    [scheme]: { ...builtinThemes.gruvbox[scheme]!, background },
  },
})

afterEach(() => {
  localStorage.clear()
  document.getElementById("iv-themes")?.remove()
  document.documentElement.removeAttribute("data-theme")
})

test("a theme picked in Settings recolours the window at once and is kept for the next launch", async () => {
  await mountApp()
  const seen: string[] = []
  const stop = watchTheme(() => seen.push(ground()))
  await openSection("appearance", "Appearance")
  await page.getByRole("combobox", { name: label }).click()
  await page.getByRole("option", { name: "Catppuccin" }).click()
  const expected = builtinThemes.catppuccin[scheme]!.background
  await expect.poll(ground).toBe(expected)
  // What the terminal, the web pages and the mini-apps wait for.
  expect(seen).toEqual([expected])
  stop()
  expect(localStorage.getItem("ivin.window.themes")).toContain(expected)
})

test("a theme file in use recolours the window at each save, and gives forest and a message once broken", async () => {
  const server = await mountApp()
  await openSection("appearance", "Appearance")
  server.setUserThemes([mine("#fefefe")])
  await page.getByRole("combobox", { name: label }).click()
  await page.getByRole("option", { name: "Mine" }).click()
  await expect.poll(ground).toBe("#fefefe")

  server.setUserThemes([mine("#fdfdfd")])
  await expect.poll(ground).toBe("#fdfdfd")

  server.setUserThemes([
    { _tag: "invalid", id: "mine", problems: [{ reason: "notJson", field: null }] },
  ])
  await expect.poll(ground).toBe(forest)
  await expect
    .element(page.getByText(/mine\.json: The file does not hold a JSON object\./).first())
    .toBeVisible()
})

test("an id in settings.json that names no theme gives forest and a message", async () => {
  const server = await mountApp()
  await openSection("appearance", "Appearance")
  server.setUserSettings({
    settings: {
      ...defaultSettings,
      window: { ...defaultSettings.window, darkTheme: "gone", lightTheme: "gone" },
    },
    problem: null,
  })
  await expect.element(page.getByText(/there is no/).first()).toBeVisible()
  expect(ground()).toBe(forest)
})

test("the forest theme file holds the colours tokens.css draws", async () => {
  await mountApp()
  const colors = /^--iv-(bg|text|accent|attention|danger|diff-\w+-hue|project-hue-\d$)/
  for (const one of themeSchemes) {
    document.documentElement.setAttribute("data-theme", `forest-${one}`)
    const style = getComputedStyle(document.documentElement)
    const file = Object.entries(themeTokens(one, builtinThemes.forest[one]!)).filter(
      ([name, value]) => colors.test(name) && value.startsWith("#"),
    )
    expect(file.length).toBeGreaterThan(20)
    expect(file.map(([name]) => [name, style.getPropertyValue(name).trim()])).toEqual(file)
  }
})
