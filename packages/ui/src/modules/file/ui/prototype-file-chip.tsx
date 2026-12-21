// PROTOTYPE — throwaway. Four variants of a file path drawn as a chip inside an answer's text (#902),
// switched by the floating bar (←/→ or its arrows), the choice kept in localStorage.
import { useAtomValue } from "@effect/atom-react"
import { Icon } from "@ivin/kit"
import { useEffect, useId, useState, useSyncExternalStore, type MouseEvent } from "react"
import { createPortal } from "react-dom"
import { fileIconsAtom } from "../../plugin/atoms/contributions.ts"
import { fileIconOf } from "../../plugin/rules/file-icon.ts"
import { fileLink, type LineRange } from "../rules/file-link.ts"
import { fileName } from "../rules/file-name.ts"
import "./prototype-file-chip.css"

const VARIANTS = [
  { key: "A", name: "Code box with an icon" },
  { key: "B", name: "Pill, prose font" },
  { key: "C", name: "Bare link, accent colour" },
  { key: "D", name: "Pill with its folder dimmed" },
  { key: "E", name: "A at B's size, on the baseline" },
] as const
type Variant = (typeof VARIANTS)[number]["key"]

const STORAGE = "prototype-file-chip-variant"
const listeners = new Set<() => void>()
const read = (): Variant => {
  const stored = localStorage.getItem(STORAGE)
  return VARIANTS.some((v) => v.key === stored) ? (stored as Variant) : "E"
}
const setVariant = (variant: Variant) => {
  localStorage.setItem(STORAGE, variant)
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const useVariant = () => useSyncExternalStore(subscribe, read)
;(window as unknown as Record<string, unknown>)["prototypeFileChip"] = setVariant

const owners: Array<string> = []

export function PrototypeFileChipBar() {
  const id = useId()
  const variant = useVariant()
  const [owner, setOwner] = useState(false)
  useEffect(() => {
    owners.push(id)
    setOwner(owners[0] === id)
    return () => {
      owners.splice(owners.indexOf(id), 1)
    }
  }, [id])
  const index = VARIANTS.findIndex((v) => v.key === variant)
  const step = (by: number) =>
    setVariant(VARIANTS[(index + by + VARIANTS.length) % VARIANTS.length]!.key)
  useEffect(() => {
    if (!owner) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest("input, textarea, [contenteditable]")) return
      if (event.key === "ArrowLeft") step(-1)
      if (event.key === "ArrowRight") step(1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })
  if (!owner) return null
  return createPortal(
    <div className="prototype-file-chip-bar">
      <button type="button" aria-label="Previous variant" onClick={() => step(-1)}>
        ←
      </button>
      <span>
        {variant} ({VARIANTS[index]!.name})
      </span>
      <button type="button" aria-label="Next variant" onClick={() => step(1)}>
        →
      </button>
    </div>,
    document.body,
  )
}

const INLINE_CODE = /`([^`\n]+)`/g
const LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g

const folders = (path: string) => path.split("/").slice(0, -1)

// The shortest label per path: its name, plus as many parent folders as two paths of one name need.
export const prototypeLabels = (
  markdown: string,
  workingFolder: string,
  homeFolder: string | undefined,
): ReadonlyMap<string, string> => {
  const paths = new Set<string>()
  const add = (target: string) => {
    const link = fileLink(target, workingFolder, homeFolder)
    if (link.kind !== "none") paths.add(link.path)
  }
  for (const [, code = ""] of markdown.matchAll(INLINE_CODE)) add(code)
  for (const [, , href = ""] of markdown.matchAll(LINK)) add(href)
  const byName = new Map<string, Array<string>>()
  for (const path of paths) byName.set(fileName(path), [...(byName.get(fileName(path)) ?? []), path])
  const labels = new Map<string, string>()
  for (const [name, same] of byName) {
    if (same.length === 1) {
      labels.set(same[0]!, name)
      continue
    }
    for (let depth = 1; ; depth++) {
      const tails = same.map((path) => [...folders(path).slice(-depth), name].join("/"))
      if (new Set(tails).size === same.length || depth > 10) {
        same.forEach((path, i) => labels.set(path, tails[i]!))
        break
      }
    }
  }
  return labels
}

const linesText = (lines: LineRange | undefined) =>
  lines === undefined ? "" : lines.start === lines.end ? `:${lines.start}` : `:${lines.start}-${lines.end}`

export function PrototypeFileChip({
  href,
  path,
  lines,
  label,
  onOpen,
}: {
  href: string
  path: string
  lines: LineRange | undefined
  label: string
  onOpen: (event: MouseEvent) => void
}) {
  const variant = useVariant()
  const fileIcons = useAtomValue(fileIconsAtom)
  const name = fileName(path)
  const icon = (
    <span className="prototype-file-chip__icon" aria-hidden>
      {fileIconOf(fileIcons, { name, folder: false, open: false }) ?? <Icon name="file" size={14} />}
    </span>
  )
  const folder = folders(path).join("/")
  return (
    <a
      className="prototype-file-chip"
      data-variant={variant}
      href={href}
      title={path + linesText(lines)}
      onClick={onOpen}
      onAuxClick={(event) => event.button === 1 && onOpen(event)}
    >
      {icon}
      <span className="prototype-file-chip__name">{variant === "D" ? name : label}</span>
      {lines && <span className="prototype-file-chip__lines">{linesText(lines)}</span>}
      {variant === "D" && folder !== "" && (
        <span className="prototype-file-chip__folder">{folder}</span>
      )}
    </a>
  )
}
