export interface MiniAppStatus {
  readonly name: string
  readonly letter: string
  readonly line: string
  readonly tone: "muted" | "danger"
  readonly busy: boolean
  readonly colors: {
    readonly background: string
    readonly text: string
    readonly muted: string
    readonly danger: string
    readonly tile: string
    readonly tileText: string
  }
  readonly font: string
}

const text = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback)

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")

// Values go into a style sheet: anything that could end a declaration falls back.
const color = (value: unknown, fallback: string) => {
  const raw = text(value)
  return /^[#a-z0-9(),.%\s/-]+$/i.test(raw) ? raw : fallback
}
const fontFamily = (value: unknown) => {
  const raw = text(value)
  return /^[\w\s,"'.-]+$/.test(raw) ? raw : "system-ui, sans-serif"
}

export const statusOf = (value: unknown): MiniAppStatus => {
  const record = (typeof value === "object" && value !== null ? value : {}) as Record<
    string,
    unknown
  >
  const colors = (
    typeof record["colors"] === "object" && record["colors"] !== null ? record["colors"] : {}
  ) as Record<string, unknown>
  return {
    name: text(record["name"], "Mini-app"),
    letter: text(record["letter"]).slice(0, 2),
    line: text(record["line"]),
    tone: record["tone"] === "danger" ? "danger" : "muted",
    busy: record["busy"] === true,
    colors: {
      background: color(colors["background"], "#0b110e"),
      text: color(colors["text"], "#e4ebe6"),
      muted: color(colors["muted"], "#9daba2"),
      danger: color(colors["danger"], "#f0644a"),
      tile: color(colors["tile"], "#8fbf98"),
      tileText: color(colors["tileText"], "#161e1a"),
    },
    font: fontFamily(record["font"]),
  }
}

// A page main loads in a mini-app's window until the mini-app answers; it runs no script.
export const statusPageHtml = (status: MiniAppStatus): string => {
  const { colors } = status
  return `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(status.name)}</title>
<style>
html,body{height:100%;margin:0}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:24px;box-sizing:border-box;background:${colors.background};color:${colors.text};font:13px/1.45 ${status.font};text-align:center;-webkit-font-smoothing:antialiased;user-select:none}
.tile{display:grid;place-items:center;width:44px;height:44px;margin-bottom:8px;border-radius:8px;background:${colors.tile};color:${colors.tileText};font-size:18px;font-weight:600;text-transform:uppercase}
.name{font-size:14px;font-weight:600}
.line{display:inline-flex;align-items:center;gap:8px;max-width:340px;color:${colors.muted}}
.line.danger{color:${colors.danger}}
.spin{flex:none;width:12px;height:12px;border:1.5px solid currentColor;border-top-color:transparent;border-radius:50%;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spin{animation:none}}
</style></head>
<body>
<div class="tile">${escapeHtml(status.letter)}</div>
<div class="name">${escapeHtml(status.name)}</div>
<div class="line${status.tone === "danger" ? " danger" : ""}">${status.busy ? '<span class="spin"></span>' : ""}<span>${escapeHtml(status.line)}</span></div>
</body></html>`
}
