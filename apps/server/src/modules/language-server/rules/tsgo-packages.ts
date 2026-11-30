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

const DEPENDENCY_SECTIONS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
]

export const declaresTypeScript = (packageJson: unknown): boolean => {
  if (typeof packageJson !== "object" || packageJson === null) return false
  const json = packageJson as Record<string, unknown>
  return DEPENDENCY_SECTIONS.some((section) => {
    const dependencies = json[section]
    return (
      typeof dependencies === "object" &&
      dependencies !== null &&
      ("typescript" in dependencies || "@typescript/native-preview" in dependencies)
    )
  })
}
