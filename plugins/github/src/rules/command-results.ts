import type { GhAccount } from "./auth-status.ts"
import { isRecord } from "./is-record.ts"

type Value = unknown

export type AccountsResult =
  | { readonly accounts: ReadonlyArray<GhAccount> }
  // `missing`: gh itself could not be found.
  | { readonly error: string; readonly missing?: boolean }

export const readAccounts = (value: Value): AccountsResult => {
  if (isRecord(value) && typeof value.error === "string")
    return { error: value.error, ...(value.missing === true && { missing: true }) }
  if (isRecord(value) && Array.isArray(value.accounts)) {
    const accounts = value.accounts.filter(
      (account): account is GhAccount =>
        isRecord(account) &&
        typeof account.host === "string" &&
        typeof account.login === "string" &&
        typeof account.active === "boolean",
    )
    return { accounts }
  }
  return { error: "ivin could not read the accounts gh knows." }
}

export const readLogin = (value: Value): string | null =>
  isRecord(value) && typeof value.login === "string" ? value.login : null

// The empty value is the Select's "gh's active account".
export const accountOptions = (
  accounts: ReadonlyArray<GhAccount>,
  chosen: string | null,
): ReadonlyArray<{ readonly value: string; readonly label: string }> => {
  // Tokens are read for github.com only, so an account on another host could not be used.
  const usable = accounts.filter((account) => account.host === "github.com")
  const known = usable.some((account) => account.login === chosen)
  return [
    { value: "", label: "gh's active account" },
    ...(chosen === null || known ? [] : [{ value: chosen, label: chosen }]),
    ...usable.map((account) => ({ value: account.login, label: account.login })),
  ]
}

export interface OnboardingCheck {
  readonly state: "checking" | "ready" | "missing" | "failed"
  readonly detail: string
  readonly fix?: string
}

// `mac`: Homebrew is the install command to show; elsewhere the step points to gh's site.
export const onboardingCheck = (result: AccountsResult | null, mac: boolean): OnboardingCheck => {
  if (result === null) return { state: "checking", detail: "" }
  if ("error" in result) {
    if (result.missing !== true) return { state: "failed", detail: result.error }
    return mac
      ? { state: "missing", detail: "Not installed", fix: "brew install gh" }
      : { state: "missing", detail: "Not installed: see cli.github.com" }
  }
  const account =
    result.accounts.find((each) => each.active && each.host === "github.com") ??
    result.accounts.find((each) => each.host === "github.com") ??
    result.accounts[0]
  return account === undefined
    ? { state: "missing", detail: "Not logged in", fix: "gh auth login" }
    : { state: "ready", detail: account.login }
}
