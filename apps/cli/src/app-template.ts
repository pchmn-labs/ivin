import sdkSource from "../../../packages/app/src/index.ts?raw"

// Bundled into the binary at build time; `pnpm-lock.yaml` and dotfiles are part of the template.
const files: Record<string, string> = import.meta.glob("../template/**", {
  query: "?raw",
  import: "default",
  eager: true,
  exhaustive: true,
})

const kitFiles: Record<string, string> = import.meta.glob("../../../packages/kit/src/**", {
  query: "?raw",
  import: "default",
  eager: true,
})

const inFolder = (folder: string) =>
  Object.entries(files)
    .filter(([path]) => path.startsWith(`../template/${folder}/`))
    .map(([path, content]) => ({ path: path.slice(`../template/${folder}/`.length), content }))

const kitSource = Object.entries(kitFiles)
  .filter(([path]) => !/\.test\.tsx?$/.test(path))
  .map(([path, content]) => ({
    path: `lib/ivin-kit/${path.slice("../../../packages/kit/src/".length)}`,
    content,
  }))

// A bare mini-app has a style of its own: neither the kit nor ivin's stylesheet.
export const templateFiles = (bare: boolean) => [
  ...inFolder("common"),
  ...(bare ? inFolder("bare") : [...inFolder("kit"), ...kitSource]),
  { path: "lib/ivin-app/index.ts", content: sdkSource },
]
