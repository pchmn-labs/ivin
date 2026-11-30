const LANGUAGE_IDS: Readonly<Record<string, string>> = {
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "typescriptreact",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "javascriptreact",
}

// The LSP language id of a file the TypeScript language server serves, null for any other.
export const languageIdOf = (path: string): string | null => {
  const extension = /\.([^./]+)$/.exec(path)?.[1]
  return extension !== undefined && Object.hasOwn(LANGUAGE_IDS, extension)
    ? LANGUAGE_IDS[extension]!
    : null
}
