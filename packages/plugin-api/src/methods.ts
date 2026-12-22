import type { Json, PrAnnotationData, TextRange } from "./types.ts"

export interface GhAccount {
  readonly host: string
  readonly login: string
  readonly active: boolean
}

interface GithubReferenceFields {
  readonly url: string
  // `owner/name`.
  readonly repo: string
  readonly number: number
  readonly title: string
  // The start of its text, as plain text.
  readonly excerpt: string
  readonly author: string | null
  // Epoch milliseconds.
  readonly updatedAt: number | null
  readonly labels: ReadonlyArray<{ readonly name: string; readonly color?: string }>
  // Whether it is in another repository than the session's.
  readonly otherRepository: boolean
}

export type GithubReference = GithubReferenceFields &
  (
    | { readonly kind: "issue"; readonly state: "open" | "completed" | "not_planned" }
    | { readonly kind: "pr"; readonly state: "open" | "draft" | "merged" | "closed" }
  )

export interface GithubListedReference {
  readonly number: number
  readonly title: string
  readonly kind: "issue" | "pr"
  readonly state: "open" | "closed" | "merged"
  // A closed issue GitHub marks "not planned", rather than completed.
  readonly notPlanned: boolean
  readonly draft: boolean
  // ISO 8601; empty when GitHub gave none.
  readonly updatedAt: string
  readonly labels: ReadonlyArray<{ readonly name: string; readonly color: string }>
}

export type GithubRepositoryReferences =
  | {
      // `owner/name`.
      readonly name: string
      readonly items: ReadonlyArray<GithubListedReference>
      // The states that may hold more than listed.
      readonly cut: ReadonlyArray<GithubListedReference["state"]>
    }
  // `name` is the folder's when gh could not read its repository.
  | { readonly name: string; readonly error: string }

export type GithubReferenceStatus = Pick<
  PrAnnotationData,
  "checks" | "checkCounts" | "review" | "merge"
>

interface GithubRepositoriesArgs {
  readonly sessionId: string
  // Absolute paths; without any, the session's working folder.
  readonly repositoryFolders?: ReadonlyArray<string>
}

// A type, not an interface, so that it is a `Json`, as `TextRange`.
export type PinData = {
  readonly itemId: string
  readonly position: number
  readonly role: "user" | "assistant"
  // When the message was sent, which the list shows.
  readonly at: number
  // The pinned part; absent for a whole message.
  readonly range?: TextRange
  // The message's start, for a whole message.
  readonly excerpt?: string
}

// Without `pageId`, the session's only open page.
interface BrowserPageArgs {
  readonly pageId?: string
}

interface BrowserPage {
  readonly pageId: string
  readonly url: string
  readonly title: string
}

// What an agent tool returns to the model: text and images, as the MCP server ivin gives the agent passes them on.
// A type, not an interface, so that it is a `Json` a handler can return.
export type AgentToolResult = {
  readonly content: ReadonlyArray<
    | { readonly type: "text"; readonly text: string }
    // `data` is the image in base64.
    | { readonly type: "image"; readonly data: string; readonly mimeType: string }
  >
}

// The arguments and the result of each method, by its full id. A plugin types its own by augmenting it, as `SlotProps`.
// `args` that accept null can be left out of a call.
export interface PluginMethods {
  // `missing`: gh itself could not be found.
  readonly "github.accounts": {
    readonly args: null
    readonly result:
      | { readonly accounts: ReadonlyArray<GhAccount> }
      | { readonly error: string; readonly missing?: boolean }
  }
  // Reads again the pull requests and issues of that session, or of every session.
  readonly "github.refresh": {
    readonly args: { readonly sessionId?: string } | null
    readonly result: null
  }
  // Null when the repository has no issue or pull request with that number.
  readonly "github.reference": {
    readonly args:
      | { readonly sessionId: string; readonly number: number }
      | { readonly sessionId: string; readonly url: string }
    readonly result: GithubReference | null
  }
  readonly "github.references": {
    readonly args: GithubRepositoriesArgs
    readonly result: { readonly repositories: ReadonlyArray<GithubRepositoryReferences> }
  }
  // Of the repositories' open pull requests.
  readonly "github.referenceStatuses": {
    readonly args: GithubRepositoriesArgs
    readonly result: {
      readonly statuses: ReadonlyArray<{
        readonly repository: string
        readonly number: number
        readonly status: GithubReferenceStatus
      }>
    }
  }
  // A null `login` is gh's active account.
  readonly "github.projectAccount": {
    readonly args: { readonly projectPath: string }
    readonly result: { readonly login: string | null }
  }
  // Fails with `not_allowed` for a plugin or a mini-app: the user chooses the account.
  readonly "github.setProjectAccount": {
    readonly args: { readonly projectPath: string; readonly login: string | null }
    readonly result: { readonly login: string | null }
  }
  // Protected: a caller lists it in its permissions. Runs as the project's account; `result` is the query's data.
  // Fails with `rate_limited` and `{ until }` (epoch milliseconds), `not_a_query` for a mutation or a subscription,
  // `graphql_errors` and `{ errors, data }`, or `failed`.
  readonly "github.query": {
    readonly args: {
      readonly projectPath: string
      readonly query: string
      readonly variables?: { readonly [name: string]: Json }
    }
    readonly result: { readonly [field: string]: Json }
  }
  readonly "pins.add": {
    readonly args: { readonly sessionId: string; readonly pins: ReadonlyArray<PinData> }
    readonly result: null
  }
  // Pins the first pin's message whole, or unpins it when it is.
  readonly "pins.toggle": {
    readonly args: { readonly sessionId: string; readonly pins: ReadonlyArray<PinData> }
    readonly result: null
  }
  readonly "pins.remove": { readonly args: { readonly id: string }; readonly result: null }
  // The `browser` methods act on the web pages of the caller's session: an agent's, or the one `ivin run` ran in.
  readonly "browser.list_pages": {
    readonly args: Record<string, never>
    readonly result: { readonly pages: ReadonlyArray<BrowserPage & { readonly sleeping: boolean }> }
  }
  readonly "browser.new_page": {
    readonly args: { readonly url: string }
    readonly result: BrowserPage
  }
  readonly "browser.navigate": {
    readonly args: BrowserPageArgs & { readonly url: string }
    readonly result: BrowserPage
  }
  readonly "browser.snapshot": {
    readonly args: BrowserPageArgs
    readonly result: BrowserPage & { readonly snapshot: string }
  }
  readonly "browser.read_text": {
    readonly args: BrowserPageArgs
    readonly result: BrowserPage & { readonly text: string }
  }
  readonly "browser.screenshot": {
    readonly args: BrowserPageArgs
    readonly result: AgentToolResult
  }
  readonly "browser.console": {
    readonly args: BrowserPageArgs
    readonly result: {
      readonly pageId: string
      readonly url: string
      readonly messages: ReadonlyArray<{
        readonly level: string
        readonly text: string
        readonly source: string
        readonly line: number
      }>
    }
  }
  readonly "browser.click": {
    readonly args: BrowserPageArgs & { readonly ref: string }
    readonly result: BrowserPage
  }
  readonly "browser.type": {
    readonly args: BrowserPageArgs & {
      readonly ref: string
      readonly text: string
      readonly clear?: boolean
      readonly submit?: boolean
    }
    readonly result: BrowserPage
  }
  readonly "browser.press": {
    readonly args: BrowserPageArgs & { readonly key: string; readonly ref?: string }
    readonly result: BrowserPage
  }
  readonly "browser.evaluate": {
    readonly args: BrowserPageArgs & { readonly expression: string }
    readonly result: { readonly pageId: string; readonly url: string; readonly result: Json }
  }
}

// Any JSON for a method `PluginMethods` does not type.
export type MethodArgs<K extends string> = K extends keyof PluginMethods
  ? PluginMethods[K] extends { readonly args: infer A }
    ? A
    : null
  : Json
export type MethodResult<K extends string> = K extends keyof PluginMethods
  ? PluginMethods[K]["result"]
  : Json

// The arguments of a call, after the method's id.
export type MethodParameters<K extends string> =
  null extends MethodArgs<K> ? [args?: MethodArgs<K>] : [args: MethodArgs<K>]

// `not_found`: no running plugin has the method. `invalid_args`: the arguments do not match its schema, and `details` holds `{ fields: [{ field, message }] }`.
// `not_permitted`: the method is protected, and the caller does not list it in its permissions.
// `failed`: its handler threw, or its plugin stopped. A method can also fail with a code of its own.
export type MethodErrorCode =
  | "not_found"
  | "invalid_args"
  | "not_permitted"
  | "timed_out"
  | "failed"

// What `useCallMethod` resolves with when the call failed; `failure` is a text to show.
export interface MethodFailure {
  readonly failure: string
  readonly code: MethodErrorCode | (string & {})
  readonly details?: Json
}
