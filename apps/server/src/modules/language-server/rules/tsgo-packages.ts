export interface TsgoPackage {
  // Folder under `@typescript/`, without its platform suffix.
  readonly name: string
  readonly binary: string
}

// TypeScript 7 ships `lib/tsc`, the preview `lib/tsgo`.
export const tsgoPackages: readonly TsgoPackage[] = [
  { name: "typescript", binary: "tsc" },
  { name: "native-preview", binary: "tsgo" },
]

export const platformSuffix = (platform: string, arch: string) => `${platform}-${arch}`
