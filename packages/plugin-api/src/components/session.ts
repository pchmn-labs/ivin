import type { ReactNode } from "react"
import type { Session } from "../types.ts"
import type { CommittedChangeListing, SessionLocationLabel } from "../host-context.ts"
import { hostComponent } from "./define-component.ts"

// `compact`: the branch alone, or the label when there is no branch, as a sidebar row shows it.
export interface SessionLocationProps {
  readonly location: SessionLocationLabel
  readonly compact?: boolean
}

// The session's location, with the working folder picker before its first message and the
// branch picker after.
export interface SessionLocationPickerProps {
  readonly session: Session
}

// The session's branch over the branch its committed changes compare with, which it lets the user
// pick for as long as the window stays open.
export interface CommittedBaseProps {
  readonly session: Session
  // A listing that failed still offers the picker, to compare with a branch that can be listed.
  readonly listing: Extract<
    CommittedChangeListing,
    { kind: "listed" | "no_origin" | "no_default_branch" | "no_merge_base" }
  >
  // In a working folder of several repositories, the one whose branch and base it shows.
  readonly repository?: { readonly name: string; readonly branch: string | null }
}

// Asks where a session whose working folder was deleted goes on.
export interface PickWorkingFolderProps {
  readonly session: Session
}

// A subagent task's whole run, drawn as the agent's turn and followed live; `preview` draws its last steps.
export interface TaskRunProps {
  readonly sessionId: string
  readonly taskId: string
  readonly preview?: boolean
}

// Opens the session's card after a hover on its child, on the right of a row or under a tab; one card per place moves between triggers.
export interface SessionCardTriggerProps {
  readonly session: Session
  readonly place: "row" | "tab"
  readonly children: ReactNode
}

// The column of turn marks in `transcript.right`.
export interface TurnMarksProps {
  readonly sessionId: string
}

// The session's action buttons in `transcript.right`, shown while the session header is hidden.
export interface SessionActionsProps {
  readonly sessionId: string
}

export const SessionLocation = hostComponent((c) => c.SessionLocation)
export const SessionLocationPicker = hostComponent((c) => c.SessionLocationPicker)
export const CommittedBase = hostComponent((c) => c.CommittedBase)
export const PickWorkingFolder = hostComponent((c) => c.PickWorkingFolder)
export const TaskRun = hostComponent((c) => c.TaskRun)
export const SessionCardTrigger = hostComponent((c) => c.SessionCardTrigger)
export const TurnMarks = hostComponent((c) => c.TurnMarks)
export const SessionActions = hostComponent((c) => c.SessionActions)
