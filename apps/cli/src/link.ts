import {
  Annotation,
  annotationRoles,
  forgeLinkOf,
  forgeRelations,
  roleOf,
} from "@ivin/contracts/annotation"
import { Effect, Schema } from "effect"
import { type Command, type Input, UsageError } from "./command.ts"
import { annotateSession, sessionIdOf, sessionOption, stringOf } from "./session-annotation.ts"

const kindNames = { pr: "a pull request", issue: "an issue" } as const

// Shared with the `link` tool of `ivin mcp`, so both check the same rules and say the same things.
export const linkArgumentsOf = (
  text: string | undefined,
  relation: string | null,
  given: string | null,
) => {
  if (text === undefined) {
    return new UsageError({ message: "ivin link needs the URL of a pull request or an issue." })
  }
  const link = forgeLinkOf(text)
  if (link === null) {
    return new UsageError({
      message: [
        `"${text}" is not the URL of a pull request or an issue. Expected one of:`,
        "  https://<host>/<owner>/<repo>/pull/<number>",
        "  https://<host>/<owner>/<repo>/issues/<number>",
        "  https://<host>/<group>/<project>/-/merge_requests/<number>",
        "  https://<host>/<group>/<project>/-/issues/<number>",
      ].join("\n"),
    })
  }
  const relations: readonly string[] = forgeRelations[link.kind].filter((r) => r !== "branch")
  if (relation === null || !relations.includes(relation)) {
    const [first, second, third] = relations
    return new UsageError({
      message: `--as must be ${first}, ${second} or ${third} for ${kindNames[link.kind]}.`,
    })
  }
  const role = annotationRoles.find((value) => value === given)
  if (given !== null && role === undefined) {
    return new UsageError({ message: "--role must be subject or related." })
  }
  return { ...link, relation, role: role ?? roleOf({ relation }) }
}

export const linkToSession = (
  sessionId: string,
  { kind, url, relation, role }: Exclude<ReturnType<typeof linkArgumentsOf>, UsageError>,
) =>
  annotateSession(sessionId, "cli", kind, { url, relation, role }).pipe(
    Effect.map((annotation) => ({
      text: `Linked ${url} to session ${sessionId} as ${relation}.`,
      annotation,
    })),
  )

const argumentsOf = (input: Input) => {
  const link = linkArgumentsOf(
    input.positionals[0],
    stringOf(input.values["as"]),
    stringOf(input.values["role"]),
  )
  if (link instanceof UsageError) return link
  const sessionId = sessionIdOf(input)
  if (sessionId instanceof UsageError) return sessionId
  return { link, sessionId }
}

export const link: Command = {
  name: "link",
  summary: "Link a pull request or an issue to a session",
  usage: "ivin link <url> --as <relation> [--role subject|related] [--session <id>]",
  description:
    "Stores a pr or issue annotation on a session, depending on the URL: a GitHub pull request or issue, or a GitLab merge request or issue, on any host. A pull request is created, referenced or reviewed by the session's work; an issue is created, referenced or resolved. The session is the one whose agent runs the command, or --session outside one. --role says whether it is the work of the session (subject) or only related to it; it defaults to related for referenced and subject for the other relations. Linking the same URL again updates its relation and role.",
  options: {
    as: {
      type: "string",
      value: "relation",
      description: "created, referenced, reviewed (pull request) or resolved (issue)",
    },
    role: {
      type: "string",
      value: "role",
      description: "subject (the session's work) or related (default: from --as)",
    },
    session: sessionOption,
  },
  maxArguments: 1,
  check: (input) => {
    const parsed = argumentsOf(input)
    return parsed instanceof UsageError ? parsed : null
  },
  run: (input) =>
    Effect.gen(function* () {
      const parsed = argumentsOf(input)
      if (parsed instanceof UsageError) return yield* parsed
      const { text, annotation } = yield* linkToSession(parsed.sessionId, parsed.link)
      return { ok: true, text, json: { annotation: Schema.encodeSync(Annotation)(annotation) } }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
