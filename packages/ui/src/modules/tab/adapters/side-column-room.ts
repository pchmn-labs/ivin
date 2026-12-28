export const NO_ROOM = "The side column shows once the window is wide enough for it."

// The stylesheet takes this element away when the window is too narrow, whether the user hid the column or not.
export const sideColumnHasRoom = (): boolean => {
  const room = document.querySelector(".iv-side-column-room")
  return room === null || getComputedStyle(room).display !== "none"
}
