import { RegistryProvider } from "@effect/atom-react"
import { FILE_SIZE_LIMIT } from "@ivin/contracts/file"
import { SessionRpcs } from "@ivin/contracts/session"
import { expect, test } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeFileSlice } from "../../../core/fake-server/file.ts"
import { fakeKeybindingSlice } from "../../../core/fake-server/keybinding.ts"
import { fakeLanguageServerSlice } from "../../../core/fake-server/language-server.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { FileView } from "./file-view.tsx"

// Below 30 frames a second, typing visibly lags.
const MAX_FRAME_MS = 1000 / 30
const KEYS = 40

const line = (n: number) =>
  `export const value${n} = compute("${n}", { retries: ${n % 7} }) // ${n}\n`
const text = (() => {
  let out = ""
  for (let n = 0; out.length < FILE_SIZE_LIMIT - 200; n++) out += line(n)
  return out
})()

test("typing in a file at the size limit keeps up with the frame rate", async () => {
  const sessionSlice = fakeSessionSlice()
  const server = composeFakeServer(
    sessionSlice,
    fakeFileSlice({ sessions: sessionSlice.sessions }),
    fakeLanguageServerSlice(),
    fakeKeybindingSlice(),
    fakeSettingSlice(),
  )
  const session = await server.call(SessionRpcs, (client) =>
    client["session.create"]({ projectPath: "/p" }),
  )
  server.files.set(`${session.workingFolder}/big.ts`, { kind: "text", text })
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ display: "flex", height: 600 }}>
        <FileView sessionId={session.id} workingFolder={session.workingFolder} path="big.ts" />
      </div>
    </RegistryProvider>,
  )
  await expect.element(page.getByText("const").first()).toHaveClass("iv-syntax-keyword")
  await page.elementLocator(document.querySelectorAll(".cm-line")[3]!).click()
  await userEvent.keyboard("{End}")

  let frames = 0
  let watching = true
  const watch = () => {
    frames++
    if (watching) requestAnimationFrame(watch)
  }
  const started = performance.now()
  requestAnimationFrame(watch)
  for (let key = 0; key < KEYS; key++) await userEvent.keyboard("x")
  watching = false
  const elapsed = performance.now() - started

  await expect.element(page.getByText(`// 3${"x".repeat(KEYS)}`)).toBeVisible()
  // On average: one frame the CI machine drops while busy elsewhere lasts exactly two 60 Hz frames.
  expect(elapsed / frames).toBeLessThan(MAX_FRAME_MS)
})
