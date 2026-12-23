// Not a module: it must run before the first paint. Its key and id are those of stored-themes.ts and theme-style.ts.
{
  const css = localStorage.getItem("ivin.window.themes")
  if (css) {
    const style = document.createElement("style")
    style.id = "iv-themes"
    style.textContent = css
    document.head.append(style)
  }
}
