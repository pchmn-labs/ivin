// Without origin's answer (`base` null), the two usual names are both kept.
export const isDefaultBranch = (branch: string, base: string | null) =>
  base === null ? branch === "main" || branch === "master" : base === `origin/${branch}`
