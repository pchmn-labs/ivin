interface ImportMeta {
  glob(
    pattern: string | readonly string[],
    options: {
      readonly query: string
      readonly import: string
      readonly eager: true
      readonly exhaustive?: boolean
    },
  ): Record<string, string>
}

declare module "*?raw" {
  const content: string
  export default content
}
