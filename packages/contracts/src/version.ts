const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/

const compareNumbers = (a: number, b: number): -1 | 0 | 1 => (a === b ? 0 : a > b ? 1 : -1)

const compareIdentifiers = (x: string, y: string): -1 | 0 | 1 => {
  const xNumber = /^\d+$/.test(x)
  const yNumber = /^\d+$/.test(y)
  if (xNumber && yNumber) return compareNumbers(Number(x), Number(y))
  if (xNumber !== yNumber) return xNumber ? -1 : 1
  return x === y ? 0 : x > y ? 1 : -1
}

// Semver order: a beta comes before its version, and numbered parts compare as numbers.
const comparePrerelease = (a: string | undefined, b: string | undefined): -1 | 0 | 1 => {
  if (a === undefined || b === undefined) return a === b ? 0 : a === undefined ? 1 : -1
  const left = a.split(".")
  const right = b.split(".")
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const x = left[index]
    const y = right[index]
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1
    const order = compareIdentifiers(x, y)
    if (order !== 0) return order
  }
  return 0
}

export const compareVersions = (a: string, b: string): -1 | 0 | 1 | null => {
  const left = VERSION.exec(a)
  const right = VERSION.exec(b)
  if (!left || !right) return null
  for (const index of [1, 2, 3]) {
    const order = compareNumbers(Number(left[index]), Number(right[index]))
    if (order !== 0) return order
  }
  return comparePrerelease(left[4], right[4])
}
