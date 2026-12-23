import { type Scenario, type Shot, openProject, mod } from "../app.ts"

const run = async (shot: Shot) => {
  const { window, shoot } = shot
  await openProject(shot)
  await window.keyboard.press(`${mod}+P`)
  await window.keyboard.type("total.ts")
  await window
    .getByRole("option", { name: /^total\.ts/ })
    .first()
    .click()
  const editor = window.getByRole("textbox", { name: "total.ts" })
  await editor.click()
  // Letters typed before the editor has the language client never open the menu.
  await editor.and(window.locator("[aria-autocomplete]")).waitFor({ timeout: 30_000 })
  await window.keyboard.press(`${mod}+ArrowDown`)
  await window.keyboard.type("\nconst server = useL")
  await window.locator(".iv-lsp-completion-signature").waitFor({ timeout: 30_000 })
  await shoot("completion")
  await window.keyboard.press("Escape")
  await window.keyboard.press("Backspace")
  await window.keyboard.type("LanguageServer(file, ", { delay: 80 })
  await window.locator(".cm-lsp-signature-tooltip").waitFor({ timeout: 30_000 })
  await shoot("signature")
  await window.keyboard.press("Escape")
}

export const editor: Scenario = { name: "editor", run }
