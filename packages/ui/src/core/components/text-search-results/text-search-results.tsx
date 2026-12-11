import type { TextSearchLine, TextSearchResultsProps } from "@ivin/plugin-api/ui"
import { useAtomValue } from "@effect/atom-react"
import type { Language } from "@codemirror/language"
import { highlightTree } from "@lezer/highlight"
import { useEffect, useMemo, useState, type KeyboardEvent } from "react"
import { fileIconsAtom } from "../../../modules/plugin/atoms/contributions.ts"
import { fileIconOf } from "../../../modules/plugin/rules/file-icon.ts"
import { highlightStyle } from "../code-view/highlight-style.ts"
import { languageNameOf, type LanguageName } from "../code-view/language-name.ts"
import { loadLanguage } from "../code-view/languages.ts"
import { Icon } from "../icon/icon.tsx"
import { lineParts, matchesOn, type Token } from "./line-parts.ts"
import "../code-view/code-view.css"
import "./text-search-results.css"

export type { TextSearchResultsProps }

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1)
const folderOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), 0))

const loaded = new Map<LanguageName, Promise<Language | null>>()

const languageOf = (name: LanguageName) => {
  let language = loaded.get(name)
  if (language === undefined) {
    language = loadLanguage[name]().then(
      (extension) => ("language" in extension ? extension.language : extension) as Language | null,
      () => null,
    )
    loaded.set(name, language)
  }
  return language
}

function useLanguage(path: string) {
  const name = languageNameOf(nameOf(path))
  const [language, setLanguage] = useState<Language | null>(null)
  useEffect(() => {
    if (name === null) return
    let current = true
    void languageOf(name).then((found) => current && setLanguage(found))
    return () => {
      current = false
    }
  }, [name])
  return language
}

// Each line is parsed alone, as the search sends no more than the line.
const tokensOf = (language: Language | null, text: string) => {
  if (language === null) return []
  const tokens: Token[] = []
  highlightTree(language.parser.parse(text), highlightStyle, (from, to, className) =>
    tokens.push({ from, to, className }),
  )
  return tokens
}

function LineText({ line, language }: { line: TextSearchLine; language: Language | null }) {
  const parts = useMemo(
    () => lineParts(line.text, tokensOf(language, line.text), line.matches),
    [line, language],
  )
  return (
    <span className="iv-text-search-results__text" data-from-middle={line.offset > 0 || undefined}>
      {parts.map((part, index) => {
        const text =
          part.className === null ? part.text : <span className={part.className}>{part.text}</span>
        return part.match ? (
          <mark key={index} className="iv-text-search-results__match">
            {text}
          </mark>
        ) : (
          <span key={index}>{text}</span>
        )
      })}
    </span>
  )
}

function FileBlock({
  path,
  lines,
  folded,
  onToggle,
  onOpen,
  selectedLine,
}: {
  path: string
  lines: ReadonlyArray<TextSearchLine>
  folded: boolean
  onToggle: () => void
  onOpen: (line: TextSearchLine) => void
  selectedLine: number | null
}) {
  const fileIcons = useAtomValue(fileIconsAtom)
  const language = useLanguage(path)
  const count = lines.reduce((sum, line) => sum + matchesOn(line), 0)
  const name = nameOf(path)
  return (
    <section className="iv-text-search-results__file" aria-label={path}>
      <button
        type="button"
        tabIndex={-1}
        className="iv-text-search-results__head"
        data-row=""
        aria-expanded={!folded}
        onClick={onToggle}
        onKeyDown={(event) => {
          if ((event.key === "ArrowLeft" && !folded) || (event.key === "ArrowRight" && folded)) {
            event.preventDefault()
            onToggle()
          }
        }}
      >
        <span className="iv-text-search-results__chevron" aria-hidden>
          <Icon name="chevron-right" size={12} />
        </span>
        <span className="iv-text-search-results__icon" aria-hidden>
          {fileIconOf(fileIcons, { name, folder: false, open: false }) ?? (
            <Icon name="file" size={14} />
          )}
        </span>
        <span className="iv-text-search-results__name">{name}</span>
        <span className="iv-text-search-results__folder">{folderOf(path)}</span>
        <span className="iv-text-search-results__count" aria-label={`${count} matches`}>
          {count}
        </span>
      </button>
      {!folded && (
        <div className="iv-text-search-results__lines">
          {lines.map((line) => (
            <button
              key={line.line}
              type="button"
              tabIndex={-1}
              className="iv-text-search-results__line"
              data-row=""
              aria-label={`Line ${line.line}: ${line.text.trim()}`}
              aria-current={selectedLine === line.line || undefined}
              onClick={() => onOpen(line)}
            >
              <span className="iv-text-search-results__number" aria-hidden>
                {line.line}
              </span>
              <LineText line={line} language={language} />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

// Up and Down move between the rows; Tab reaches the list once, on its first row.
const moveFocus = (event: KeyboardEvent<HTMLElement>) => {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-row]")]
  const at = rows.indexOf(document.activeElement as HTMLElement)
  const next =
    event.key === "Home"
      ? rows[0]
      : event.key === "End"
        ? rows.at(-1)
        : rows[event.key === "ArrowDown" ? Math.min(at + 1, rows.length - 1) : Math.max(at - 1, 0)]
  if (next === undefined) return
  event.preventDefault()
  next.focus()
}

export function TextSearchResults({
  files,
  folded,
  onToggle,
  onOpen,
  selected,
}: TextSearchResultsProps) {
  return (
    <div
      className="iv-text-search-results"
      role="region"
      aria-label="Search results"
      tabIndex={0}
      onKeyDown={moveFocus}
      onFocus={(event) => {
        // Shift+Tab out of a row lands here first, and must go on.
        if (event.target !== event.currentTarget) return
        if (event.currentTarget.contains(event.relatedTarget)) return
        event.currentTarget.querySelector<HTMLElement>("[data-row]")?.focus()
      }}
    >
      {files.map((file) => (
        <FileBlock
          key={file.path}
          path={file.path}
          lines={file.lines}
          folded={folded.has(file.path)}
          onToggle={() => onToggle(file.path)}
          onOpen={(line) => onOpen(file.path, line)}
          selectedLine={selected?.path === file.path ? selected.line : null}
        />
      ))}
    </div>
  )
}
