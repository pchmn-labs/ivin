// Electron gives a File picked this way its disk path, so it takes the same road as a dropped one.
export const pickFiles = (): Promise<ReadonlyArray<File>> =>
  new Promise((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.multiple = true
    input.addEventListener("change", () => resolve([...(input.files ?? [])]))
    input.addEventListener("cancel", () => resolve([]))
    input.click()
  })
