import {
  selectionFeature,
  syncDataLoaderFeature,
  type ItemInstance,
  type TreeDataLoader,
} from "@headless-tree/core"
import { useTree } from "@headless-tree/react/react-compiler"
import { useAtomValue } from "@effect/atom-react"
import { useVirtualizer } from "@tanstack/react-virtual"
import type { MenuItem, TreeEdit, TreeProps, TreeRow, TreeRowStatus } from "@ivin/plugin-api/ui"
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
} from "react"
import { useCommandHandlers } from "../../../modules/command/hooks/use-command-handler.ts"
import { isMac } from "../../../modules/keybinding/adapters/platform.ts"
import { fileIconsAtom } from "../../../modules/plugin/atoms/contributions.ts"
import { fileIconOf } from "../../../modules/plugin/rules/file-icon.ts"
import { settingsAtom } from "../../../modules/setting/atoms/settings.ts"
import { Icon } from "../icon/icon.tsx"
import { ContextMenu } from "../menu/menu.tsx"
import { TextField } from "../text-field/text-field.tsx"
import "./tree.css"

export type { TreeEdit, TreeProps, TreeRow }

// One row and its padding; keep in step with `--iv-tree-row-height`.
const ROW_HEIGHT = 24
const OVERSCAN = 8
const ROOT = "\0root"
// Keys typed closer together than this make one name to jump to.
const TYPE_AHEAD_MS = 800

const FILE_STATUS: Record<TreeRowStatus, { readonly label: string; readonly letter: string }> = {
  modified: { label: "Modified", letter: "M" },
  added: { label: "Added", letter: "A" },
  untracked: { label: "Untracked", letter: "U" },
  deleted: { label: "Deleted", letter: "D" },
  conflicted: { label: "Conflicted", letter: "C" },
  ignored: { label: "Ignored by git", letter: "" },
}

const statusLabel = (row: TreeRow) => {
  if (row.status === undefined) return undefined
  if (row.expanded === null || row.status === "ignored") return FILE_STATUS[row.status].label
  return row.status === "conflicted" ? "Has conflicts" : "Has changes"
}

function StatusMark({ row }: { row: TreeRow }) {
  if (row.status === undefined || row.status === "ignored") return null
  if (row.expanded !== null) return <span className="iv-tree__dot" aria-hidden />
  return (
    <span className="iv-tree__letter" aria-hidden>
      {FILE_STATUS[row.status].letter}
    </span>
  )
}

function Name({ row }: { row: TreeRow }) {
  if (row.match === undefined) return <span className="iv-tree__name">{row.name}</span>
  const [start, end] = row.match
  return (
    <span className="iv-tree__name">
      {row.name.slice(0, start)}
      <mark className="iv-tree__match">{row.name.slice(start, end)}</mark>
      {row.name.slice(end)}
    </span>
  )
}

function NameField({ edit }: { edit: TreeEdit }) {
  const field = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    const input = field.current
    if (input === null) return
    input.focus()
    const [start, end] = edit.selection ?? [0, edit.initial.length]
    input.setSelectionRange(start, end)
  }, [edit.id])
  return (
    <TextField
      ref={field}
      size="xs"
      className="iv-tree__field"
      defaultValue={edit.initial}
      label={edit.label}
      aria-invalid={edit.invalid}
      spellCheck={false}
      onChange={(event) => edit.onChange(event.target.value)}
      onKeyDown={(event) => {
        // The tree's keys and the window's keybindings stay out of the field.
        event.stopPropagation()
        if (event.key === "Enter") {
          event.preventDefault()
          edit.onSubmit(event.currentTarget.value, "enter")
        } else if (event.key === "Escape") {
          event.preventDefault()
          edit.onCancel()
        }
      }}
      onBlur={(event) => edit.onSubmit(event.currentTarget.value, "blur")}
      onClick={(event) => event.stopPropagation()}
    />
  )
}

interface Structure {
  readonly byId: ReadonlyMap<string, TreeRow>
  readonly children: ReadonlyMap<string, ReadonlyArray<string>>
  readonly parents: ReadonlyMap<string, string>
  readonly expanded: Array<string>
}

const structureOf = (rows: ReadonlyArray<TreeRow>): Structure => {
  const byId = new Map<string, TreeRow>()
  const children = new Map<string, Array<string>>([[ROOT, []]])
  const parentOf = new Map<string, string>()
  const parents: Array<string> = [ROOT]
  const expanded: Array<string> = []
  for (const row of rows) {
    byId.set(row.id, row)
    parents.length = row.depth + 1
    const parent = parents[row.depth] ?? ROOT
    parentOf.set(row.id, parent)
    const siblings = children.get(parent)
    if (siblings === undefined) children.set(parent, [row.id])
    else siblings.push(row.id)
    parents.push(row.id)
    if (row.expanded === true) expanded.push(row.id)
  }
  return { byId, children, parents: parentOf, expanded }
}

// The rows stay out of the tab order: the tree takes the focus and names its active row, so the
// focus survives a row scrolled out of the virtualised list.
export function Tree({
  label,
  rows,
  onToggle,
  onOpen,
  revealId = null,
  contextMenu,
  onSelectionChange,
  onFocusChange,
  edit = null,
  footer,
  "data-testid": testId,
}: TreeProps) {
  const domId = useId()
  const fileIcons = useAtomValue(fileIconsAtom)
  const folderIcons = useAtomValue(settingsAtom).files.folderIcons
  const scroller = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const typed = useRef({ text: "", at: 0 })
  const revealed = useRef<string | null>(null)
  // Every row's folder seen so far, to find where the focus goes when its row is hidden.
  const knownParents = useRef(new Map<string, string>())
  const [hasFocus, setHasFocus] = useState(false)
  // No row looks active until the tree takes the focus or a row is clicked.
  const [engaged, setEngaged] = useState(false)
  const [menuItems, setMenuItems] = useState<ReadonlyArray<MenuItem>>([])

  const structure = useMemo(() => structureOf(rows), [rows])
  const latest = useRef(structure)
  latest.current = structure
  const [dataLoader] = useState<TreeDataLoader<TreeRow | null>>(() => ({
    getItem: (id) => latest.current.byId.get(id) ?? null,
    getChildren: (id) => [...(latest.current.children.get(id) ?? [])],
  }))

  const tree = useTree<TreeRow | null>({
    rootItemId: ROOT,
    dataLoader,
    getItemName: (item) => item.getItemData()?.name ?? "",
    isItemFolder: (item) => item.getItemData()?.expanded != null,
    features: [syncDataLoaderFeature, selectionFeature],
    state: { expandedItems: structure.expanded },
    scrollToItem: (item) => virtualizer.scrollToIndex(item.getItemMeta().index),
  })()
  useEffect(() => {
    for (const [id, parent] of structure.parents) knownParents.current.set(id, parent)
    tree.rebuildTree()
    const selected = tree.getState().selectedItems ?? []
    const shown = selected.filter((id) => structure.byId.has(id))
    if (shown.length < selected.length) tree.setSelectedItems(shown)
    let focusedId = tree.getState().focusedItem ?? undefined
    if (focusedId === undefined || structure.byId.has(focusedId)) return
    while (focusedId !== undefined && focusedId !== ROOT && !structure.byId.has(focusedId))
      focusedId = knownParents.current.get(focusedId)
    if (focusedId === undefined || focusedId === ROOT) return
    tree.getItemInstance(focusedId).setFocused()
    anchorAt(focusedId)
  }, [tree, structure])

  useEffect(() => {
    if (revealId === null) revealed.current = null
    if (revealId === null || revealed.current === revealId || !structure.byId.has(revealId)) return
    revealed.current = revealId
    const item = tree.getItemInstance(revealId)
    item.setFocused()
    tree.setSelectedItems([revealId])
    anchorAt(revealId)
    virtualizer.scrollToIndex(item.getItemMeta().index)
  }, [tree, structure, revealId])

  const items = tree.getItems()
  const found = items.indexOf(tree.getFocusedItem())
  const focusedIndex = found === -1 ? 0 : found
  const focused = items[focusedIndex]

  // The React Compiler skips this component, as TanStack Virtual hands back one mutable instance.
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
  })
  const visible = virtualizer.getVirtualItems()
  const before = visible[0]?.start ?? 0
  const after = virtualizer.getTotalSize() - (visible.at(-1)?.end ?? 0)
  useLayoutEffect(() => {
    list.current?.style.setProperty("--iv-tree-before", `${before}px`)
    list.current?.style.setProperty("--iv-tree-after", `${after}px`)
  }, [before, after])

  const selectedIds = tree.getState().selectedItems ?? []
  const reportedSelection = useRef<ReadonlyArray<string>>([])
  useEffect(() => {
    const last = reportedSelection.current
    if (last.length === selectedIds.length && last.every((id, i) => id === selectedIds[i])) return
    reportedSelection.current = selectedIds
    onSelectionChange?.(selectedIds)
  })

  const editId = edit?.id ?? null
  useEffect(() => {
    if (editId === null) return
    const index = items.findIndex((item) => item.getId() === editId)
    if (index !== -1) virtualizer.scrollToIndex(index)
  }, [editId])
  const wasEditing = useRef(false)
  useEffect(() => {
    // The field took the focus from the tree; Enter or Escape gives it back.
    if (wasEditing.current && editId === null && document.activeElement === document.body)
      list.current?.focus()
    wasEditing.current = editId !== null
  }, [editId])

  const openMenuAt = (target: EventTarget) => {
    if (contextMenu === undefined) return
    const rowId = (target as Element).closest<HTMLElement>("[data-row-id]")?.dataset.rowId
    if (rowId === undefined) return setMenuItems(contextMenu([]))
    const selected = tree.getState().selectedItems ?? []
    if (selected.includes(rowId)) return setMenuItems(contextMenu(selected))
    setEngaged(true)
    tree.getItemInstance(rowId).setFocused()
    tree.setSelectedItems([rowId])
    anchorAt(rowId)
    setMenuItems(contextMenu([rowId]))
  }

  const rowDomId = (index: number) => `${domId}-${index}`
  // Internal to the library.
  const anchor = () => tree.getDataRef<{ selectUpToAnchorId?: string }>().current
  const anchorAt = (id: string) => {
    anchor().selectUpToAnchorId = id
  }
  const hasAnchor = () => {
    const id = anchor().selectUpToAnchorId
    return id !== undefined && latest.current.byId.has(id)
  }

  const moveTo = (index: number, extend = false) => {
    const target = items[Math.max(0, Math.min(items.length - 1, index))]
    if (target === undefined) return
    setEngaged(true)
    if (extend && !hasAnchor() && focused !== undefined) anchorAt(focused.getId())
    target.setFocused()
    if (extend) target.selectUpTo(false)
    else {
      tree.setSelectedItems([target.getId()])
      anchorAt(target.getId())
    }
    virtualizer.scrollToIndex(target.getItemMeta().index)
  }

  const activate = (item: ItemInstance<TreeRow | null>) => {
    const row = item.getItemData()
    if (row === null) return
    if (row.expanded === null) onOpen?.(row.id)
    else onToggle(row.id)
  }

  const rowsInView = () => {
    const top = scroller.current?.scrollTop ?? 0
    const height = scroller.current?.clientHeight ?? 0
    const first = Math.ceil(top / ROW_HEIGHT)
    const last = Math.max(first, Math.floor((top + height) / ROW_HEIGHT) - 1)
    return { first, last, page: Math.max(1, last - first) }
  }
  // As in VS Code: to the edge of the view first, then a page past it.
  const pageDown = () => {
    const { last, page } = rowsInView()
    moveTo(focusedIndex < last ? last : focusedIndex + page)
  }
  const pageUp = () => {
    const { first, page } = rowsInView()
    moveTo(focusedIndex > first ? first : focusedIndex - page)
  }

  const onFocused = (run: (item: ItemInstance<TreeRow | null>) => void) => () => {
    if (focused !== undefined) run(focused)
  }
  useCommandHandlers(
    {
      "tree.focusNext": () => moveTo(focusedIndex + 1),
      "tree.focusPrevious": () => moveTo(focusedIndex - 1),
      "tree.selectNext": () => moveTo(focusedIndex + 1, true),
      "tree.selectPrevious": () => moveTo(focusedIndex - 1, true),
      "tree.focusFirst": () => moveTo(0),
      "tree.focusLast": () => moveTo(items.length - 1),
      "tree.focusPageDown": pageDown,
      "tree.focusPageUp": pageUp,
      "tree.expandOrEnter": onFocused((item) => {
        const row = item.getItemData()
        if (row === null || row.expanded === null) return
        if (!row.expanded) onToggle(row.id)
        else if (item.getChildren().length > 0) moveTo(focusedIndex + 1)
      }),
      "tree.collapseOrParent": onFocused((item) => {
        const row = item.getItemData()
        if (row?.expanded === true) return onToggle(row.id)
        const parent = item.getParent()
        if (parent !== undefined && parent.getId() !== ROOT) moveTo(parent.getItemMeta().index)
      }),
      "tree.open": onFocused(activate),
    },
    hasFocus,
  )

  const typeAhead = (event: KeyboardEvent) => {
    if (event.key.length !== 1 || event.metaKey || event.ctrlKey || event.altKey) return
    const now = Date.now()
    const key = event.key.toLowerCase()
    const t = typed.current
    const typing = now - t.at <= TYPE_AHEAD_MS && t.text !== ""
    // A space continues a name; on its own it is `tree.open`.
    if (key === " " && !typing) return
    t.text = typing ? t.text + key : key
    if (key === " ") event.preventDefault()
    t.at = now
    // A first key looks past the active row, so the same letter again goes to the next match.
    const start = t.text.length === 1 ? focusedIndex + 1 : focusedIndex
    const order = [...items.slice(start), ...items.slice(0, start)]
    const match = order.find((item) => item.getItemName().toLowerCase().startsWith(t.text))
    if (match === undefined) return
    event.preventDefault()
    moveTo(match.getItemMeta().index)
  }

  const onRowClick = (event: MouseEvent, item: ItemInstance<TreeRow | null>) => {
    setEngaged(true)
    item.setFocused()
    // Ctrl-click is a right click on macOS.
    const toggle = isMac() ? event.metaKey : event.ctrlKey
    if (event.shiftKey) return item.selectUpTo(toggle)
    anchorAt(item.getId())
    if (toggle) return item.toggleSelect()
    tree.setSelectedItems([item.getId()])
    activate(item)
  }

  return (
    <div
      className="iv-tree"
      data-keybinding-area="tree"
      data-folder-icons={folderIcons || undefined}
      data-testid={testId}
    >
      <TreeMenu items={contextMenu === undefined ? null : menuItems}>
        <div
          className="iv-tree__list"
          ref={scroller}
          onContextMenu={(event) => {
            // The menu's first opening sends the list a click of its own, not on a row.
            if (event.nativeEvent.isTrusted) openMenuAt(event.target)
          }}
        >
          <div
            {...tree.getContainerProps(label)}
            ref={list}
            className="iv-tree__rows"
            tabIndex={0}
            aria-multiselectable
            {...(engaged &&
              focused !== undefined && { "aria-activedescendant": rowDomId(focusedIndex) })}
            onKeyDown={typeAhead}
            onFocus={() => {
              setHasFocus(true)
              setEngaged(true)
              onFocusChange?.(true)
            }}
            onBlur={() => {
              setHasFocus(false)
              onFocusChange?.(false)
            }}
          >
            {visible.map(({ index }) => {
              const item = items[index]
              const row = item?.getItemData()
              if (item === undefined || row == null) return null
              const { tabIndex: _, onClick: __, ...props } = item.getProps()
              const folder = row.expanded !== null
              return (
                <div
                  key={item.getKey()}
                  {...props}
                  id={rowDomId(index)}
                  data-row-id={row.id}
                  className="iv-tree__row"
                  data-active={(engaged && index === focusedIndex) || undefined}
                  data-status={row.status}
                  aria-description={statusLabel(row)}
                  onClick={(event) => onRowClick(event, item)}
                >
                  {Array.from({ length: row.depth }, (_, level) => (
                    <span key={level} className="iv-tree__indent" />
                  ))}
                  {row.expanded === null ? null : (
                    <span className="iv-tree__chevron" aria-hidden>
                      <Icon name="chevron-right" size={12} />
                    </span>
                  )}
                  {folder && !folderIcons ? null : (
                    <span className="iv-tree__icon" aria-hidden>
                      {fileIconOf(fileIcons, {
                        name: row.name,
                        folder,
                        open: row.expanded === true,
                      }) ?? <Icon name={folder ? "folder" : "file"} size={14} />}
                    </span>
                  )}
                  {edit !== null && edit.id === row.id ? (
                    <NameField edit={edit} />
                  ) : (
                    <>
                      <Name row={row} />
                      <StatusMark row={row} />
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </TreeMenu>
      {footer != null && <div className="iv-tree__footer">{footer}</div>}
    </div>
  )
}

function TreeMenu({
  items,
  children,
}: {
  items: ReadonlyArray<MenuItem> | null
  children: ReactElement
}) {
  return items === null ? children : <ContextMenu items={items}>{children}</ContextMenu>
}
