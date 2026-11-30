export const pathInFolder = (path: string, folder: string): string | null => {
  const prefix = folder.endsWith("/") ? folder : `${folder}/`
  return path.startsWith(prefix) ? path.slice(prefix.length) : null
}
