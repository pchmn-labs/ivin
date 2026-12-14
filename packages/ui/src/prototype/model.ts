import { useState } from "react"

export type Place = "ivin" | "Default browser"

export interface Rule {
  readonly id: string
  readonly pattern: string
  readonly openIn: Place
}

export const PLACES: ReadonlyArray<{ value: Place; label: string }> = [
  { value: "ivin", label: "ivin" },
  { value: "Default browser", label: "Default browser" },
]

const SAMPLE: ReadonlyArray<Rule> = [
  { id: "r1", pattern: "^https://(www\\.)?figma\\.com/", openIn: "Default browser" },
  { id: "r2", pattern: "^https://meet\\.google\\.com/", openIn: "Default browser" },
  { id: "r3", pattern: "^https://(.*\\.)?zoom\\.us/(j|wc/", openIn: "Default browser" },
  { id: "r4", pattern: "^https://github\\.com/acme/", openIn: "ivin" },
]

// Null when the pattern is a valid regex; an empty pattern is a rule not written yet.
export const regexProblem = (pattern: string): string | null => {
  if (pattern === "") return null
  try {
    new RegExp(pattern)
    return null
  } catch (error) {
    const reason =
      String((error as Error).message)
        .split(": ")
        .at(-1) ?? ""
    return `Not a valid regex: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}.`
  }
}

export const firstMatch = (rules: ReadonlyArray<Rule>, url: string): number =>
  rules.findIndex((rule) => {
    if (rule.pattern === "" || regexProblem(rule.pattern) !== null) return false
    return new RegExp(rule.pattern).test(url)
  })

let next = 10

export function useRules() {
  const empty = new URLSearchParams(location.search).get("empty") === "1"
  const [rules, setRules] = useState<ReadonlyArray<Rule>>(empty ? [] : SAMPLE)
  const [openLinksIn, setOpenLinksIn] = useState<Place>("ivin")
  const update = (id: string, change: Partial<Omit<Rule, "id">>) =>
    setRules((all) => all.map((rule) => (rule.id === id ? { ...rule, ...change } : rule)))
  const add = (): string => {
    const id = `r${++next}`
    setRules((all) => [...all, { id, pattern: "", openIn: "Default browser" }])
    return id
  }
  const remove = (id: string) => setRules((all) => all.filter((rule) => rule.id !== id))
  const move = (id: string, by: number) =>
    setRules((all) => {
      const from = all.findIndex((rule) => rule.id === id)
      const to = from + by
      if (from < 0 || to < 0 || to >= all.length) return all
      const copy = [...all]
      const [rule] = copy.splice(from, 1)
      copy.splice(to, 0, rule!)
      return copy
    })
  const moveTo = (id: string, target: string, after: boolean) =>
    setRules((all) => {
      const rule = all.find((r) => r.id === id)!
      const rest = all.filter((r) => r.id !== id)
      const at = rest.findIndex((r) => r.id === target) + (after ? 1 : 0)
      return [...rest.slice(0, at), rule, ...rest.slice(at)]
    })
  return { rules, openLinksIn, setOpenLinksIn, update, add, remove, move, moveTo }
}

export type RulesModel = ReturnType<typeof useRules>
