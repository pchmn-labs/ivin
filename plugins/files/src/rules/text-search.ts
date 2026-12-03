import type { TextSearchFound, TextSearchQuery } from "@ivin/plugin-api/ui"

// What the user typed and turned on in the search view; globs as typed, comma-separated.
export interface SearchForm {
  readonly text: string
  readonly matchCase: boolean
  readonly wholeWord: boolean
  readonly regex: boolean
  readonly include: string
  readonly exclude: string
  readonly ignored: boolean
}

export const EMPTY_SEARCH: SearchForm = {
  text: "",
  matchCase: false,
  wholeWord: false,
  regex: false,
  include: "",
  exclude: "",
  ignored: false,
}

const globsOf = (typed: string) =>
  typed
    .split(",")
    .map((glob) => glob.trim())
    .filter((glob) => glob !== "")

// Null while there is nothing to search for.
export const queryOf = (form: SearchForm): TextSearchQuery | null =>
  form.text === ""
    ? null
    : {
        text: form.text,
        matchCase: form.matchCase,
        wholeWord: form.wholeWord,
        regex: form.regex,
        include: globsOf(form.include),
        exclude: globsOf(form.exclude),
        ignored: form.ignored,
      }

const counted = (count: number, word: string) =>
  `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`

export const resultsSummary = ({ files, count, limited }: TextSearchFound) =>
  `${counted(count, "result")} in ${counted(files.length, "file")}${limited ? " (limited)" : ""}`

// The globs the search is narrowed to, for the folded Advanced options.
export const scopeOf = (form: SearchForm) =>
  [
    ...(globsOf(form.include).length > 0 ? [`in ${globsOf(form.include).join(", ")}`] : []),
    ...(globsOf(form.exclude).length > 0 ? [`not ${globsOf(form.exclude).join(", ")}`] : []),
  ].join(" · ")
