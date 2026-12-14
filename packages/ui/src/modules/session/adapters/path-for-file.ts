import "../../../core/desktop-bridge.ts"

// Null for a file with no copy on disk, such as one dragged out of a web page.
export const pathForFile = (file: File): string | null => window.ivin?.pathForFile(file) || null
