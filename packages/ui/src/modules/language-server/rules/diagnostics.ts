interface LspPosition {
  readonly line: number
  readonly character: number
}

export interface LspDiagnostic {
  readonly range: { readonly start: LspPosition; readonly end: LspPosition }
  readonly severity?: number
  readonly message: string
  readonly source?: string
  readonly code?: number | string
  readonly tags?: ReadonlyArray<number>
}

export interface ViewDiagnostic {
  readonly from: number
  readonly to: number
  readonly severity: "error" | "warning" | "info" | "hint"
  readonly message: string
  readonly source?: string
  readonly markClass?: string
}

const SEVERITIES = ["error", "warning", "info", "hint"] as const
const UNNECESSARY = 1

const sourceLabel = (source: string, code: number | string | undefined) =>
  code === undefined ? source : `${source}(${code})`

// Code the server tags as unnecessary is faded, whatever severity it reports it with.
export const toViewDiagnostic = (
  item: LspDiagnostic,
  offsetOf: (position: LspPosition) => number,
): ViewDiagnostic => {
  const unused = item.tags?.includes(UNNECESSARY) === true
  return {
    from: offsetOf(item.range.start),
    to: offsetOf(item.range.end),
    severity: unused ? "hint" : (SEVERITIES[(item.severity ?? 1) - 1] ?? "error"),
    message: item.message,
    ...(item.source !== undefined && { source: sourceLabel(item.source, item.code) }),
    ...(unused && { markClass: "iv-lsp-unused" }),
  }
}
