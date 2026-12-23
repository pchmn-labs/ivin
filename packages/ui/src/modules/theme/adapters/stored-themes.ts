// Read by public/stored-themes.js at the next launch, before the settings and the theme files arrive.
export const storeThemes = (css: string): void => localStorage.setItem("ivin.window.themes", css)
