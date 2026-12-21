import { AGENT_OVERLAY_TOKENS } from "@ivin/contracts/web-page"

export type AgentOverlayLook = Readonly<Record<string, string>>

// Values go into a style sheet: anything that could end a declaration is dropped.
const SAFE_VALUE = /^[#\w\s(),.%/"'-]+$/

export const agentOverlayLookOf = (value: unknown): AgentOverlayLook => {
  if (typeof value !== "object" || value === null) return {}
  const record = value as Record<string, unknown>
  const look: Record<string, string> = {}
  for (const name of AGENT_OVERLAY_TOKENS) {
    const token = record[name]
    if (typeof token === "string" && SAFE_VALUE.test(token)) look[name] = token.trim()
  }
  return look
}

const CSS = `
html, body { margin: 0; height: 100%; overflow: hidden; background: transparent; }
body { font-family: var(--iv-font-sans, system-ui, sans-serif); -webkit-font-smoothing: antialiased; cursor: default; user-select: none; }
.strip { position: absolute; top: 0; left: 0; right: 0; height: 2px; overflow: hidden; background: color-mix(in srgb, var(--iv-accent) 25%, transparent); transition: opacity var(--iv-duration-slow) var(--iv-ease-out); }
.strip::after { content: ""; position: absolute; inset: 0; width: 30%; background: var(--iv-accent); animation: strip 1300ms var(--iv-ease-in-out) infinite; }
.outline { position: absolute; border: 2px solid var(--iv-accent); border-radius: 8px; animation: land 1200ms 260ms var(--iv-ease-out) both; }
.cursor { position: absolute; top: 0; left: 0; display: flex; align-items: flex-start; transition: transform 300ms var(--iv-ease-in-out), opacity var(--iv-duration-slow) var(--iv-ease-out); }
.cursor svg { flex: none; overflow: visible; margin: -1.5px 0 0 -1.5px; fill: var(--iv-agent-cursor); stroke: white; stroke-width: 1.6; stroke-linejoin: miter; stroke-miterlimit: 10; paint-order: stroke; filter: drop-shadow(0 1px 1.5px rgb(0 0 0 / 0.45)); }
.label { position: absolute; top: 20px; left: 10px; display: flex; align-items: center; gap: 6px; padding: 2px 8px 2px 7px; border: 1px solid var(--iv-border-strong); border-radius: var(--iv-radius-sm); background: var(--iv-bg-raised); box-shadow: var(--iv-shadow-overlay); color: var(--iv-text); font-size: var(--iv-text-xs); line-height: var(--iv-text-xs-lh); font-weight: var(--iv-weight-medium); white-space: nowrap; transform-origin: top left; animation: pop 160ms 260ms var(--iv-ease-out) both; }
.label::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--iv-accent); }
.cursor[data-flip] .label { right: 4px; left: auto; transform-origin: top right; }
.shot { position: absolute; right: 12px; bottom: 12px; display: flex; align-items: center; gap: 8px; padding: 8px 12px; border: 1px solid var(--iv-border-strong); border-radius: var(--iv-radius-md); background: var(--iv-bg-raised); box-shadow: var(--iv-shadow-overlay); color: var(--iv-text); font-size: var(--iv-text-sm); transform-origin: bottom right; animation: shot 1600ms var(--iv-ease-out) forwards; }
.shot svg { width: 14px; height: 14px; fill: currentColor; }
body[data-ending] .strip, body[data-ending] .cursor { opacity: 0; }
@keyframes strip { from { transform: translateX(-100%); } to { transform: translateX(340%); } }
@keyframes land { 0% { opacity: 0; transform: scale(1.06); } 14% { opacity: 1; transform: scale(1); } 75% { opacity: 1; } 100% { opacity: 0; } }
@keyframes pop { from { opacity: 0; transform: scale(0.9); } }
@keyframes shot { 0% { opacity: 0; transform: scale(2.4); } 20% { opacity: 1; transform: scale(1); } 80% { opacity: 1; } 100% { opacity: 0; } }
@keyframes hold { 0% { opacity: 1; } 100% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .strip { background: var(--iv-accent); }
  .strip::after { display: none; }
  .cursor, .strip { transition: none; }
  .label { animation: none; }
  .outline { animation: hold 1200ms steps(1, end) forwards; }
  .shot { animation: hold 1600ms steps(1, end) forwards; }
}
`

const POINTER =
  '<svg width="14" height="22" viewBox="0 0 14 22" aria-hidden="true"><path d="M1.5 1.5V16.2L5 12.9L7.5 18.8L9.6 17.9L7.1 12.1H11.9Z"/></svg>'

const EYE =
  '<svg viewBox="0 0 256 256" aria-hidden="true"><path d="M247.31,124.76c-.35-.79-8.82-19.58-27.65-38.41C194.57,61.26,162.88,48,128,48S61.43,61.26,36.34,86.35C17.51,105.18,9,124,8.69,124.76a8,8,0,0,0,0,6.5c.35.79,8.82,19.57,27.65,38.4C61.43,194.74,93.12,208,128,208s66.57-13.26,91.66-38.34c18.83-18.83,27.3-37.61,27.65-38.4A8,8,0,0,0,247.31,124.76ZM128,192c-30.78,0-57.67-11.19-79.93-33.25A133.47,133.47,0,0,1,25,128,133.33,133.33,0,0,1,48.07,97.25C70.33,75.19,97.22,64,128,64s57.67,11.19,79.93,33.25A133.46,133.46,0,0,1,231.05,128C223.84,141.46,192.43,192,128,192Zm0-112a48,48,0,1,0,48,48A48.05,48.05,0,0,0,128,80Zm0,80a32,32,0,1,1,32-32A32,32,0,0,1,128,160Z"/></svg>'

// Runs in the overlay; the desktop app calls `agent.*` with values it serialized itself.
const SCRIPT = `
const POINTER = ${JSON.stringify(POINTER)};
const EYE = ${JSON.stringify(EYE)};
const make = (className, parent = document.body) => {
  const element = document.createElement("div");
  element.className = className;
  parent.append(element);
  return element;
};
let cursor = null;
window.agent = {
  look(css) { document.getElementById("look").textContent = css; },
  begin() {
    delete document.body.dataset.ending;
    if (document.querySelector(".strip") === null) make("strip");
  },
  mark(target) {
    document.querySelector(".outline")?.remove();
    const outline = make("outline");
    Object.assign(outline.style, {
      left: target.x - 4 + "px", top: target.y - 4 + "px",
      width: target.width + 8 + "px", height: target.height + 8 + "px",
    });
    const x = target.x + target.width / 2;
    const y = target.y + target.height / 2;
    if (cursor === null) {
      cursor = make("cursor");
      cursor.innerHTML = POINTER;
      cursor.style.transition = "none";
      cursor.style.transform = "translate(" + x + "px, " + y + "px)";
      cursor.getBoundingClientRect();
      cursor.style.transition = "";
    }
    cursor.style.transform = "translate(" + x + "px, " + y + "px)";
    cursor.toggleAttribute("data-flip", x > innerWidth - 190);
    cursor.querySelector(".label")?.remove();
    make("label", cursor).textContent = target.label;
  },
  shot() {
    document.querySelector(".shot")?.remove();
    const card = make("shot");
    card.innerHTML = EYE;
    card.append("Screenshot sent to the agent");
  },
  end() { document.body.dataset.ending = ""; },
};
`

export const lookCss = (look: AgentOverlayLook) =>
  `:root{${Object.entries(look)
    .map(([name, value]) => `${name}:${value};`)
    .join("")}}`

export const agentOverlayHtml = (look: AgentOverlayLook) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><style>${CSS}</style><style id="look">${lookCss(look)}</style></head><body><script>${SCRIPT}</script></body></html>`
