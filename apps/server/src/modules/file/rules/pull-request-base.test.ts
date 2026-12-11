import { expect, test } from "vitest"
import { pullRequestBase } from "./pull-request-base.ts"

const pr = (url: string, fields: object = {}) => ({
  url,
  state: "open",
  relation: "branch",
  head: "feat/above",
  base: "feat/below",
  ...fields,
})

test("takes the target branch of the pull request from the branch, in a repository of its remotes", () => {
  const remotes = ["git@github.com:Acme/App.git"]
  expect(
    pullRequestBase([pr("https://github.com/acme/app/pull/3")], "feat/above", remotes),
  ).toEqual({
    base: "origin/feat/below",
    url: "https://github.com/acme/app/pull/3",
  })
  expect(
    pullRequestBase([pr("https://github.com/acme/app/pull/3")], "feat/other", remotes),
  ).toBeNull()
  expect(
    pullRequestBase([pr("https://github.com/acme/api/pull/3")], "feat/above", remotes),
  ).toBeNull()
})

test("reads https, ssh and GitLab remotes", () => {
  const prs = [pr("https://gitlab.com/group/sub/app/-/merge_requests/9")]
  expect(
    pullRequestBase(prs, "feat/above", ["https://gitlab.com/group/sub/app.git"]),
  ).toMatchObject({ base: "origin/feat/below" })
  expect(pullRequestBase(prs, "feat/above", ["ssh://git@gitlab.com/group/sub/app"])).toMatchObject({
    base: "origin/feat/below",
  })
})

test("leaves out a pull request the session only cites or reviews", () => {
  const remotes = ["https://github.com/acme/app"]
  const cited = pr("https://github.com/acme/app/pull/4", { relation: "referenced" })
  expect(pullRequestBase([cited], "feat/above", remotes)).toBeNull()
  const created = pr("https://github.com/acme/app/pull/4", { relation: "created" })
  expect(pullRequestBase([created], "feat/above", remotes)).toMatchObject({
    base: "origin/feat/below",
  })
})

test("prefers an open pull request to a closed one", () => {
  const prs = [
    pr("https://github.com/acme/app/pull/1", { state: "closed", base: "main" }),
    pr("https://github.com/acme/app/pull/2", { state: "draft" }),
  ]
  expect(pullRequestBase(prs, "feat/above", ["https://github.com/acme/app"])).toMatchObject({
    base: "origin/feat/below",
  })
})
