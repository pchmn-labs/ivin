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

export const letterOf = (name: string): string => name.trim().charAt(0)

export const hueOf = (id: string): 0 | 1 | 2 | 3 | 4 | 5 => {
  let sum = 0
  for (const char of id) sum = (sum + char.charCodeAt(0)) % 6
  return sum as 0 | 1 | 2 | 3 | 4 | 5
}

// The key of the app's `WebPage`; the page view and its `useLive` must agree on it.
export const pageKeyOf = (appId: string, folder: string | undefined): string =>
  `mini-app:${appId}\n${folder ?? ""}`
