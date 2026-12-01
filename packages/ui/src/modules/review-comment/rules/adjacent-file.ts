// The file after or before `current` in `files`; null past either end, or when `current` is not there.
export const adjacentFile = (
  files: ReadonlyArray<string>,
  current: string,
  step: 1 | -1,
): string | null => {
  const index = files.indexOf(current)
  return index === -1 ? null : (files[index + step] ?? null)
}
