import approvals from "../../../../../../plugins/approvals/package.json" with { type: "json" }
import browser from "../../../../../../plugins/browser/package.json" with { type: "json" }
import changes from "../../../../../../plugins/changes/package.json" with { type: "json" }
import childSessions from "../../../../../../plugins/child-sessions/package.json" with { type: "json" }
import composer from "../../../../../../plugins/composer/package.json" with { type: "json" }
import defaultSidebar from "../../../../../../plugins/default-sidebar/package.json" with { type: "json" }
import defaultTabBar from "../../../../../../plugins/default-tab-bar/package.json" with { type: "json" }
import fileIcons from "../../../../../../plugins/file-icons/package.json" with { type: "json" }
import github from "../../../../../../plugins/github/package.json" with { type: "json" }
import files from "../../../../../../plugins/files/package.json" with { type: "json" }
import inactiveSessions from "../../../../../../plugins/inactive-sessions/package.json" with { type: "json" }
import miniApps from "../../../../../../plugins/mini-apps/package.json" with { type: "json" }
import messages from "../../../../../../plugins/messages/package.json" with { type: "json" }
import pins from "../../../../../../plugins/pins/package.json" with { type: "json" }
import workItems from "../../../../../../plugins/work-items/package.json" with { type: "json" }
import questions from "../../../../../../plugins/questions/package.json" with { type: "json" }
import quotes from "../../../../../../plugins/quotes/package.json" with { type: "json" }
import sessions from "../../../../../../plugins/sessions/package.json" with { type: "json" }
import terminal from "../../../../../../plugins/terminal/package.json" with { type: "json" }
import toolCalls from "../../../../../../plugins/tool-calls/package.json" with { type: "json" }
import transcriptLane from "../../../../../../plugins/transcript-lane/package.json" with { type: "json" }
import usage from "../../../../../../plugins/usage/package.json" with { type: "json" }
import working from "../../../../../../plugins/working/package.json" with { type: "json" }

// Static like the UI's `builtin-plugins.ts`, so the server knows the settings of plugins it never loads.
export const builtinPackages: ReadonlyArray<string> = [
  JSON.stringify(approvals),
  JSON.stringify(browser),
  JSON.stringify(changes),
  JSON.stringify(childSessions),
  JSON.stringify(composer),
  JSON.stringify(defaultSidebar),
  JSON.stringify(defaultTabBar),
  JSON.stringify(fileIcons),
  JSON.stringify(files),
  JSON.stringify(github),
  JSON.stringify(inactiveSessions),
  JSON.stringify(messages),
  JSON.stringify(miniApps),
  JSON.stringify(pins),
  JSON.stringify(workItems),
  JSON.stringify(questions),
  JSON.stringify(quotes),
  JSON.stringify(sessions),
  JSON.stringify(terminal),
  JSON.stringify(toolCalls),
  JSON.stringify(transcriptLane),
  JSON.stringify(usage),
  JSON.stringify(working),
]
