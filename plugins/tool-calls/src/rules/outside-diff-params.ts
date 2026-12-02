import type { ViewParams } from "@ivin/plugin-api/ui"

export const outsideDiffTitle = (params: ViewParams) =>
  typeof params["path"] === "string" ? `${params["path"].split("/").at(-1)} diff` : "Diff"
