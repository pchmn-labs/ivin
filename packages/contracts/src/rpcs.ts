import type { RpcGroup } from "effect/rpc"
import { AnnotationRpcs } from "./annotation.ts"
import { CliRpcs } from "./cli.ts"
import { FileRpcs } from "./file.ts"
import { KeybindingRpcs } from "./keybinding.ts"
import { LanguageServerRpcs } from "./language-server.ts"
import { LogRpcs } from "./log.ts"
import { MiniAppRpcs } from "./mini-app.ts"
import { OnboardingRpcs } from "./onboarding.ts"
import { PluginRpcs } from "./plugin.ts"
import { ProjectRpcs } from "./project.ts"
import { ReviewCommentRpcs } from "./review-comment.ts"
import { ServerRpcs } from "./server.ts"
import { SessionRpcs } from "./session.ts"
import { SettingRpcs } from "./setting.ts"
import { TabRpcs } from "./tab.ts"
import { TerminalRpcs } from "./terminal.ts"
import { ThemeRpcs } from "./theme.ts"
import { TranscriptRpcs } from "./transcript.ts"
import { WorktreeRpcs } from "./worktree.ts"

export const Rpcs = ServerRpcs.merge(
  AnnotationRpcs,
  CliRpcs,
  FileRpcs,
  KeybindingRpcs,
  LanguageServerRpcs,
  LogRpcs,
  MiniAppRpcs,
  OnboardingRpcs,
  PluginRpcs,
  ProjectRpcs,
  ReviewCommentRpcs,
  SessionRpcs,
  SettingRpcs,
  TabRpcs,
  TerminalRpcs,
  ThemeRpcs,
  TranscriptRpcs,
  WorktreeRpcs,
)

type AnyRpc = RpcGroup.Rpcs<typeof Rpcs>

// A new `ivin` command adds the RPCs it calls here.
const cliSocketTags = [
  "annotation.add",
  "miniApp.appsFolder",
  "miniApp.attach",
  "miniApp.list",
  "miniApp.output",
  "miniApp.restart",
  "miniApp.start",
  "miniApp.stop",
  "plugin.agentInstructions",
  "plugin.callTool",
  "plugin.check",
  "plugin.create",
  "plugin.install",
  "plugin.lock",
  "plugin.methods",
  "plugin.readLog",
  "plugin.reload",
  "plugin.run",
  "plugin.setEnabled",
  "plugin.spec",
  "plugin.status",
  "plugin.uninstall",
  "plugin.update",
  "server.doctor",
  "server.getRunOptions",
  "server.listHarnesses",
  "session.createChild",
  "session.showDrawing",
  "session.inspect",
  "session.list",
  "session.listOthers",
  "session.readMessages",
  "session.rename",
  "session.sendToSession",
  "setting.get",
  "setting.set",
] as const satisfies ReadonlyArray<AnyRpc["_tag"]>

const isCliSocketTag = (tag: string) => (cliSocketTags as ReadonlyArray<string>).includes(tag)

export const CliSocketRpcs = Rpcs.omit(
  ...([...Rpcs.requests.keys()].filter((tag) => !isCliSocketTag(tag)) as AnyRpc["_tag"][]),
) as unknown as RpcGroup.RpcGroup<
  Extract<AnyRpc, { readonly _tag: (typeof cliSocketTags)[number] }>
>
