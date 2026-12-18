import type { DesktopMiniAppWindowContent } from "../../../core/desktop-bridge.ts"

type Colors = DesktopMiniAppWindowContent["status"]["colors"]

// A custom property holds the token as written, so a probe element's computed colour resolves it.
const resolve = (probe: HTMLElement, token: string) => {
  probe.style.color = `var(${token})`
  return getComputedStyle(probe).color
}

export const themeColors = (hue: number): { readonly colors: Colors; readonly font: string } => {
  const probe = document.createElement("span")
  probe.hidden = true
  document.body.append(probe)
  try {
    return {
      colors: {
        background: resolve(probe, "--iv-bg-card"),
        text: resolve(probe, "--iv-text"),
        muted: resolve(probe, "--iv-text-muted"),
        danger: resolve(probe, "--iv-danger"),
        tile: resolve(probe, `--iv-project-hue-${hue}`),
        tileText: resolve(probe, "--iv-bg"),
      },
      font: getComputedStyle(document.body).fontFamily,
    }
  } finally {
    probe.remove()
  }
}
