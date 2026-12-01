import type { DiffLine } from "@ivin/contracts/file"

export const LINES = 10_000

const code = (n: number) =>
  `export const value${n} = compute("${n}", { retries: ${n % 7} }) // ${n}`

// Hunks of 3 context lines around a replaced line and an added one, as an agent's edits look.
export const bigHunks = (() => {
  const result: { header: string; lines: DiffLine[] }[] = []
  let oldLine = 1
  let newLine = 1
  for (let n = 0; n < LINES; n += 8) {
    const lines: DiffLine[] = []
    const context = (k: number) =>
      lines.push({
        kind: "context",
        text: code(n + k),
        oldLine: oldLine++,
        newLine: newLine++,
        changed: null,
      })
    result.push({ header: `@@ -${oldLine},7 +${newLine},8 @@`, lines })
    for (let k = 0; k < 3; k++) context(k)
    lines.push({
      kind: "deleted",
      text: code(n + 3),
      oldLine: oldLine++,
      newLine: null,
      changed: [14, 20],
    })
    lines.push({
      kind: "added",
      text: `${code(n + 3)}!`,
      oldLine: null,
      newLine: newLine++,
      changed: [14, 21],
    })
    lines.push({
      kind: "added",
      text: code(n + 4),
      oldLine: null,
      newLine: newLine++,
      changed: null,
    })
    for (let k = 5; k < 8; k++) context(k)
  }
  return result
})()
