import { type RefObject, useEffect, useRef, useState } from "react"

export interface DraftItem {
  readonly id: string
  readonly name: string
  readonly bytes: number
  readonly image: boolean
}

export interface DragState {
  readonly active: boolean
  readonly images: number
  readonly files: number
}

const PICKS: ReadonlyArray<Omit<DraftItem, "id">> = [
  { name: "invoice-2026-11.pdf", bytes: 248_000, image: false },
  { name: "sessions-export.csv", bytes: 1_240_000, image: false },
  { name: "settings-screenshot.png", bytes: 412_000, image: true },
  { name: "Architecture review — notes.md", bytes: 9_800, image: false },
]

let picked = 0
const isImage = (type: string) => /^image\/(png|jpeg|gif|webp)$/.test(type)

export function useDraft() {
  const [items, setItems] = useState<ReadonlyArray<DraftItem>>([])
  const add = (added: ReadonlyArray<Omit<DraftItem, "id">>) =>
    setItems((current) => [
      ...current,
      ...added.map((item) => ({ ...item, id: crypto.randomUUID() })),
    ])
  return {
    items,
    // Stands in for the system file picker: two files each time.
    pick: () => add([PICKS[picked++ % PICKS.length]!, PICKS[picked++ % PICKS.length]!]),
    add,
    remove: (id: string) => setItems((current) => current.filter((item) => item.id !== id)),
  }
}

const NONE: DragState = { active: false, images: 0, files: 0 }

// Real drags from Finder; D pins a drag of one image and one file, D again drops them.
export function useDrag(
  panel: RefObject<HTMLElement | null>,
  onDrop: (items: ReadonlyArray<Omit<DraftItem, "id">>) => void,
) {
  const [drag, setShown] = useState<DragState>(NONE)
  const latest = useRef<DragState>(NONE)
  const setDrag = (next: DragState) => {
    latest.current = next
    setShown(next)
  }
  useEffect(() => {
    const element = panel.current
    if (!element) return
    let depth = 0
    const carries = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false
    const count = (event: DragEvent): DragState => {
      const items = [...(event.dataTransfer?.items ?? [])].filter((item) => item.kind === "file")
      const images = items.filter((item) => isImage(item.type)).length
      return { active: true, images, files: items.length - images }
    }
    const enter = (event: DragEvent) => {
      if (!carries(event)) return
      depth++
      setDrag(count(event))
    }
    const leave = (event: DragEvent) => {
      if (!carries(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDrag(NONE)
    }
    const over = (event: DragEvent) => {
      if (carries(event)) event.preventDefault()
    }
    const drop = (event: DragEvent) => {
      if (!carries(event)) return
      event.preventDefault()
      depth = 0
      setDrag(NONE)
      onDrop(
        [...(event.dataTransfer?.files ?? [])].map((file) => ({
          name: file.name,
          bytes: file.size,
          image: isImage(file.type),
        })),
      )
    }
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.isContentEditable || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key !== "d" && event.key !== "D") return
      if (!latest.current.active) return setDrag({ active: true, images: 1, files: 1 })
      setDrag(NONE)
      onDrop([
        { name: "login-error.png", bytes: 182_000, image: true },
        { name: "server.log", bytes: 3_400_000, image: false },
      ])
    }
    element.addEventListener("dragenter", enter)
    element.addEventListener("dragleave", leave)
    element.addEventListener("dragover", over)
    element.addEventListener("drop", drop)
    document.addEventListener("keydown", key)
    return () => {
      element.removeEventListener("dragenter", enter)
      element.removeEventListener("dragleave", leave)
      element.removeEventListener("dragover", over)
      element.removeEventListener("drop", drop)
      document.removeEventListener("keydown", key)
    }
  })
  return drag
}

export const dragSummary = ({ images, files }: DragState) => {
  const parts = [
    images > 0 && `${images} image${images === 1 ? "" : "s"}`,
    files > 0 && `${files} file${files === 1 ? "" : "s"}`,
  ].filter(Boolean)
  return parts.length === 0 ? "files" : parts.join(" and ")
}
