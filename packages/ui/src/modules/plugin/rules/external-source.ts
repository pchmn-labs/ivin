import type { ExternalPluginSource } from "@ivin/contracts/plugin"

// `https://user:token@host/…` would show the token.
const withoutCredentials = (url: string) => url.replace(/^(https?:\/\/)[^/]*@/i, "$1")

export const externalSourceText = ({ url, path, ref }: ExternalPluginSource): string => {
  const repository = withoutCredentials(url)
  const folder = path === null ? repository : `${repository.replace(/(\.git)?\/*$/, "")}/${path}`
  return ref === null ? folder : `${folder} at ${ref}`
}
