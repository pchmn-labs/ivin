import sdkSource from "../../../packages/app/src/index.ts?raw"

// Bundled into the binary at build time; `pnpm-lock.yaml` and dotfiles are part of the template.
const files: Record<string, string> = import.meta.glob("../template/**", {
  query: "?raw",
  import: "default",
  eager: true,
  exhaustive: true,
})

export const templateFiles = [
  ...Object.entries(files).map(([path, content]) => ({
    path: path.slice("../template/".length),
    content,
  })),
  { path: "lib/ivin-app/index.ts", content: sdkSource },
]
