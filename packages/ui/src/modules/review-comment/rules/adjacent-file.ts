export const adjacentFile = (
  files: ReadonlyArray<string>,
  current: string,
  step: 1 | -1,
): string | null => {
  const index = files.indexOf(current)
  return index === -1 ? null : (files[index + step] ?? null)
}
