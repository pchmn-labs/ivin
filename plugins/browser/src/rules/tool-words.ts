import type { AgentToolWords } from "@ivin/plugin-api/ui"
import type { ToolName } from "./tool-name.ts"
import { hostOf } from "./site.ts"

type Label = AgentToolWords["label"]

const either =
  (running: string, done: string): Label =>
  (_input, succeeded) =>
    succeeded ? done : running

const toSite =
  (running: string, done: string): Label =>
  ({ url }, succeeded) =>
    `${succeeded ? done : running} ${(typeof url === "string" && hostOf(url)) || "a page"}`

// The present forms are those the page's address bar shows during the call.
const LABELS: Readonly<Record<ToolName, Label>> = {
  list_pages: either("Listing the open pages", "Listed the open pages"),
  new_page: toSite("Opening", "Opened"),
  navigate: toSite("Going to", "Went to"),
  snapshot: either("Reading the page", "Read the page"),
  read_text: either("Reading the page", "Read the page"),
  screenshot: either("Taking a screenshot", "Took a screenshot"),
  console: either("Reading the console", "Read the console"),
  click: either("Clicking", "Clicked"),
  // Never the text: it can be a password.
  type: either("Typing", "Typed"),
  press: ({ key }, succeeded) =>
    `${succeeded ? "Pressed" : "Pressing"} ${typeof key === "string" ? key : "a key"}`,
  evaluate: either("Running a script on the page", "Ran a script on the page"),
}

export const TOOL_WORDS: Readonly<Record<string, AgentToolWords>> = Object.fromEntries(
  Object.entries(LABELS).map(([name, label]) => [
    name,
    {
      icon: "globe",
      label,
      summary: { running: "using the browser", done: "used the browser" },
    } satisfies AgentToolWords,
  ]),
)
