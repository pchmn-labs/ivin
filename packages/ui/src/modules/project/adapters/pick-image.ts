import "../../../core/desktop-bridge.ts"

export const pickImage = (): Promise<string | null> => window.ivin.pickImage()
