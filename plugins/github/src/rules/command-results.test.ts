import { expect, test } from "vitest"
import { accountOptions, onboardingCheck, readAccounts, readLogin } from "./command-results.ts"

test("the accounts command's answer is an account list or an error", () => {
  expect(readAccounts({ error: "gh is not installed" })).toEqual({ error: "gh is not installed" })
  expect(
    readAccounts({ accounts: [{ host: "github.com", login: "a", active: true }, { nope: 1 }] }),
  ).toEqual({
    accounts: [{ host: "github.com", login: "a", active: true }],
  })
  expect(readAccounts(null)).toHaveProperty("error")
})

test("a login is read from the project's answer, anything else is no account", () => {
  expect(readLogin({ login: "a" })).toBe("a")
  expect(readLogin({ login: null })).toBeNull()
  expect(readLogin(undefined)).toBeNull()
})

test("the options start with gh's active account, leave out accounts of other hosts, and keep a chosen account gh no longer lists", () => {
  const accounts = [
    { host: "github.com", login: "ada", active: true },
    { host: "ghe.example.com", login: "ada-work", active: false },
  ]
  expect(accountOptions(accounts, null)).toEqual([
    { value: "", label: "gh's active account" },
    { value: "ada", label: "ada" },
  ])
  expect(accountOptions(accounts, "gone")[1]).toEqual({ value: "gone", label: "gone" })
  expect(accountOptions(accounts, "ada")).toHaveLength(2)
})

test("the onboarding's check: the active github.com login, or how to install gh or log in", () => {
  const accounts = [
    { host: "ghe.example.com", login: "ada-work", active: true },
    { host: "github.com", login: "ada", active: false },
  ]
  expect(onboardingCheck({ accounts }, true)).toEqual({ state: "ready", detail: "ada" })
  expect(onboardingCheck({ accounts: [] }, true)).toMatchObject({
    state: "missing",
    fix: "gh auth login",
  })
  expect(onboardingCheck({ error: "no gh", missing: true }, true)).toMatchObject({
    state: "missing",
    fix: "brew install gh",
  })
  expect(onboardingCheck({ error: "no gh", missing: true }, false)).not.toHaveProperty("fix")
  expect(onboardingCheck({ error: "gh failed" }, true)).toEqual({
    state: "failed",
    detail: "gh failed",
  })
})
