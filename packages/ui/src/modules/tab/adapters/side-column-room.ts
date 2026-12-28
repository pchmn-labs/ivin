import { notify } from "../../../core/components/notification/notification-manager.ts"

// The stylesheet takes the room away when the window is too narrow, whether the user hid the column or not.
// False once the notice that says so shows; a session that is not on screen gets none.
export const sideColumnHasRoom = (sessionId: string): boolean => {
  const room = document.querySelector(
    `[data-link-session="${CSS.escape(sessionId)}"] > .iv-side-column-room`,
  )
  if (room === null || getComputedStyle(room).display !== "none") return true
  notify({ message: "The side column shows once the window is wide enough for it." })
  return false
}
