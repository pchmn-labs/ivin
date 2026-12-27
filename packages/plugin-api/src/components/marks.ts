import type { ReactNode } from "react"
import type { Session } from "../types.ts"
import { hostComponent } from "./define-component.ts"

export type IconName =
  | "archive"
  | "image"
  | "image-broken"
  | "trash"
  | "restore"
  | "plus"
  | "folder-open"
  | "send"
  | "square"
  | "stop"
  | "check"
  | "x"
  | "chevron-down"
  | "chevron-right"
  | "ellipsis"
  | "terminal"
  | "file"
  | "upload"
  | "pencil"
  | "circle-alert"
  | "triangle-alert"
  | "circle-info"
  | "circle-check"
  | "loader"
  | "copy"
  | "git-branch"
  | "git-pull-request"
  | "git-pull-request-draft"
  | "git-merge"
  | "git-pull-request-closed"
  | "issue-open"
  | "issue-not-planned"
  | "folder"
  | "worktree"
  | "brain"
  | "wrench"
  | "user"
  | "sparkles"
  | "arrow-down"
  | "arrow-up"
  | "arrow-left"
  | "arrow-right"
  | "arrows-left-right"
  | "arrows-down-up"
  | "enter"
  | "funnel"
  | "panel-left"
  | "new-session"
  | "search"
  | "stack"
  | "robot"
  | "arrows-out"
  | "tabs"
  | "split"
  | "panel-bottom"
  | "gear"
  | "brackets-curly"
  | "app-window"
  | "collapse-all"
  | "message"
  | "eye"
  | "lock"
  | "eye-slash"
  | "clock"
  | "chart-pie-slice"
  | "diff"
  | "question"
  | "exclamation"
  | "undo"
  | "download"
  | "restart"
  | "external-link"
  | "pin"
  | "pin-fill"
  | "pin-slash"
  | "quote"
  | "globe"
  | "chats"
  | "palette"
  | "files"
  | "layout"
  | "hard-drives"
  | "puzzle-piece"
  | "list-checks"
  | "shield-check"
  | "keyboard"
  | "github"
  | "dots-six-vertical"

export interface IconProps {
  readonly name: IconName
  readonly size?: 12 | 14 | 16 | 20
  readonly label?: string
}

// What a session waits for: `attention` is amber, for an approval; `question` is blue.
export type SignalTone = "attention" | "question"

export interface StatusMarkProps {
  readonly status: "working" | "waiting" | "idle" | "failed"
  readonly label: string
  readonly showLabel?: boolean
}

// The session's harness mark, with its status over it and as its accessible name.
export interface SessionMarkProps {
  readonly status: Session["status"]
  readonly harness: Session["harness"]
  // Draws "?" in place of "!" on a session waiting on the agent's questions.
  readonly waitingFor?: Session["waitingFor"]
  // Listed in a tooltip over the mark of a session in background.
  readonly tasks?: Session["backgroundTasks"]
  // Leads with the project's icon, the harness or the status in its corner.
  readonly projectPath?: Session["projectPath"]
  // An unseen idle session draws a green check in its corner, except while it is on screen in a focused window.
  readonly sessionId?: Session["id"]
  readonly unseen?: Session["unseen"]
}

// The harness's own mark, in its brand colour, named for screen readers.
export interface HarnessMarkProps {
  readonly harness: Session["harness"]
  readonly size?: 12 | 14 | 16
}

// "now", "5 min", "3 d"…, kept current while shown.
export interface RelativeTimeProps {
  readonly at: Session["lastActivityAt"]
}

// The project's icon: its creature or first letter in its hue, or the image the user chose.
export interface ProjectMarkProps {
  readonly name: string
  // Tells projects of one name apart; without it the first open project with this name shows.
  readonly path?: string
  readonly size?: 10 | 12 | 16 | 20
}

export type Tone =
  | "accent"
  | "danger"
  | "muted"
  | "faint"
  | "hue-0"
  | "hue-1"
  | "hue-2"
  | "hue-3"
  | "hue-4"
  | "hue-5"

// An 18px icon on a neutral square, such as a pull request's state.
export interface StatusTileProps {
  readonly icon: IconName
  readonly tone: Tone
  // A plain dot on the square's bottom-right corner.
  readonly dot?: "accent" | "attention" | "danger"
  readonly label: string
}

// A small dot that says a state; `busy` pulses, `attention` is the dashed amber outline, `ring` marks a variant such as edit mode.
export interface StatusDotProps {
  readonly tone: "accent" | "busy" | "danger" | "attention" | "muted"
  readonly ring?: boolean
  readonly label: string
}

// A letter on a hue of the project palette, for a thing with no icon of its own.
export interface LetterTileProps {
  readonly letter: string
  // Drawn in place of the letter, on the same tile.
  readonly icon?: IconName
  readonly hue: 0 | 1 | 2 | 3 | 4 | 5
  readonly size?: 16 | 20 | 32
}

// A short status on a tinted pill, such as "2 failing · 5 passed".
export interface PillProps {
  readonly tone: Tone
  readonly icon?: IconName
  // A filled check or cross disc, or a spinner, before the text; in place of `icon`.
  readonly status?: "passed" | "failed" | "running"
  readonly children: ReactNode
}

export const Icon = hostComponent((c) => c.Icon)
export const StatusMark = hostComponent((c) => c.StatusMark)
export const SessionMark = hostComponent((c) => c.SessionMark)
export const HarnessMark = hostComponent((c) => c.HarnessMark)
export const RelativeTime = hostComponent((c) => c.RelativeTime)
export const ProjectMark = hostComponent((c) => c.ProjectMark)
export const StatusTile = hostComponent((c) => c.StatusTile)
export const Pill = hostComponent((c) => c.Pill)
export const StatusDot = hostComponent((c) => c.StatusDot)
export const LetterTile = hostComponent((c) => c.LetterTile)
