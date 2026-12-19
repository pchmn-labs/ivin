import type { ViewParams } from "@ivin/plugin-api/ui"

export interface AppParams {
  readonly appId: string
  readonly project: string
  readonly folder: string | undefined
}

export const appParamsOf = (params: ViewParams): AppParams => ({
  appId: typeof params["appId"] === "string" ? params["appId"] : "",
  project: typeof params["project"] === "string" ? params["project"] : "",
  folder: typeof params["folder"] === "string" ? params["folder"] : undefined,
})

// `folder` is left out when absent: a view parameter is JSON, with no undefined.
export const appViewParams = (appId: string, project: string, folder?: string): ViewParams => ({
  appId,
  project,
  ...(folder !== undefined && { folder }),
})

// The key of the app's `WebPage`; the page view and its `useLive` must agree on it.
// A user mini-app runs once per project, so two projects' tabs need pages of their own.
export const pageKeyOf = (appId: string, folder: string | undefined, project: string): string =>
  `mini-app:${appId}\n${folder ?? ""}\n${project}`
