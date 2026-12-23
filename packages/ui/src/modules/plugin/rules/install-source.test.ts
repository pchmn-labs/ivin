import { expect, test } from "vitest"
import { EMPTY_DRAFT, withUrl } from "./install-source.ts"

const typed = (text: string) => withUrl({ ...EMPTY_DRAFT, path: "kept" }, text)

test("a git URL changes only the URL", () => {
  for (const url of ["https://github.com/acme/plugins.git", "git@github.com:acme/plugins.git"]) {
    expect(typed(url)).toEqual({ url, path: "kept", ref: "" })
  }
})

test("the address of a GitHub folder fills the URL, the branch and the folder", () => {
  expect(
    typed(" https://github.com/acme/plugins/tree/main/packages/my%20plugin/?tab=readme "),
  ).toEqual({ url: "https://github.com/acme/plugins.git", path: "packages/my plugin", ref: "main" })
  expect(typed("https://github.com/acme/plugins/tree/v1")).toEqual({
    url: "https://github.com/acme/plugins.git",
    path: "",
    ref: "v1",
  })
  expect(typed("https://github.com/acme/plugins/tree/main/100%")).toMatchObject({ path: "100%" })
})

test("an install command fills every field, its options before what its link says", () => {
  expect(
    typed("ivin plugin install https://github.com/acme/plugins.git --path plugins/jira --ref=v2"),
  ).toEqual({ url: "https://github.com/acme/plugins.git", path: "plugins/jira", ref: "v2" })
  expect(
    typed("$ ivin plugin install --ref v2 https://github.com/acme/plugins/tree/main/jira"),
  ).toEqual({ url: "https://github.com/acme/plugins.git", path: "jira", ref: "v2" })
})
