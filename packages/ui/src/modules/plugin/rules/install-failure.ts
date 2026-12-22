import type { PluginInstallProblem, PluginNotInstalled } from "@ivin/contracts/plugin"
import { errorTag } from "../../../shared/rules/error-tag.ts"

export interface InstallFailure {
  readonly message: string
  readonly gitOutput?: string
}

const PROBLEM_TEXT: Record<PluginInstallProblem, (id: string) => string> = {
  notFetched: () =>
    "ivin could not fetch this repository. Check the URL and the branch, and that git can fetch it from your terminal.",
  noFolder: () => "This repository has no such folder. Check the folder.",
  badRef: () => "This is not the name of a branch or a tag. Check the branch.",
  noPlugin: () =>
    "There is no plugin there: ivin found no package.json. Enter the folder that holds the plugin.",
  badManifest: () =>
    "The package.json there does not describe an ivin plugin. Enter the folder that holds the plugin.",
  idOfBuiltin: (id) =>
    `ivin ships a plugin with the id “${id}”, so this one cannot be installed. Its author has to change its id.`,
  idOfUserPlugin: (id) =>
    `A plugin of your ~/.ivin/plugins folder has the id “${id}”. Remove it or change its id to install this one.`,
  idInstalled: (id) =>
    `“${id}” is already installed from git. Update it from its line, or uninstall it first.`,
  idChanged: (id) =>
    `The repository now holds another plugin, with the id “${id}”. Uninstall this one, then install the other.`,
  noPluginsFolder: () => "This ivin runs without a plugins folder, so it cannot install a plugin.",
}

const isNotInstalled = (error: unknown): error is PluginNotInstalled =>
  errorTag(error) === "PluginNotInstalled"

export const installFailure = (error: unknown): InstallFailure => {
  if (!isNotInstalled(error)) return { message: "ivin could not install the plugin. Try again." }
  return {
    message: PROBLEM_TEXT[error.problem](error.id ?? ""),
    ...(error.gitOutput !== undefined && { gitOutput: error.gitOutput }),
  }
}

export const updateFailure = (error: unknown, name: string): InstallFailure => {
  if (errorTag(error) === "PluginNotFound") return { message: `“${name}” is no longer installed.` }
  if (!isNotInstalled(error)) return { message: `ivin could not update “${name}”.` }
  if (error.problem === "notFetched") {
    return {
      message: `ivin could not fetch “${name}” from its repository. Check that git can fetch it from your terminal.`,
      ...(error.gitOutput !== undefined && { gitOutput: error.gitOutput }),
    }
  }
  if (error.problem === "badManifest") {
    return {
      message: `The package.json of “${name}” in its repository no longer describes an ivin plugin.`,
    }
  }
  return error.problem === "idChanged"
    ? installFailure(error)
    : { message: `The repository no longer holds “${name}” where it was installed from.` }
}
