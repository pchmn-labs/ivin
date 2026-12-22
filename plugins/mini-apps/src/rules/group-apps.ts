import type { MiniApp } from "@ivin/plugin-api/ui"

export interface AppGroup {
  readonly label: string
  readonly apps: ReadonlyArray<MiniApp>
}

export const groupApps = (apps: ReadonlyArray<MiniApp>): ReadonlyArray<AppGroup> =>
  [
    { label: "This project", apps: apps.filter((app) => app.scope === "project") },
    { label: "Yours · ~/.ivin/apps", apps: apps.filter((app) => app.scope === "user") },
  ].filter((group) => group.apps.length > 0)
