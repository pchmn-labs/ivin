import type { ExternalPluginSource } from "@ivin/contracts/plugin"

// `https://user:token@host/…` would show the token.
const withoutCredentials = (url: string) => url.replace(/^(https?:\/\/)[^/]*@/i, "$1")

export const externalSourceText = ({ url, path, ref }: ExternalPluginSource): string =>
  [withoutCredentials(url), path !== null && `folder ${path}`, ref !== null && `at ${ref}`]
    .filter(Boolean)
    .join(", ")
