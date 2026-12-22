// The plugin's stylesheet, limited to the elements under its contributions' `data-plugin` wrapper
// and stopped at any other contribution drawn inside them. Returns what takes it away.
export const addPluginStyle = (pluginId: string, css: string): (() => void) => {
  const own = new CSSStyleSheet()
  // Parsed alone first, so a stray `}` in the file cannot close the scope around it.
  own.replaceSync(css)
  const rules = Array.from(own.cssRules, (rule) => rule.cssText).join("\n")
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(
    `@scope ([data-plugin="${pluginId}"]) to ([data-plugin]:not([data-plugin="${pluginId}"])) {\n${rules}\n}`,
  )
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  return () => {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== sheet)
  }
}
