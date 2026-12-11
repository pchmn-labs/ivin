import { expect, test } from "vitest"
import { pullRequestBase } from "./pull-request-base.ts"

const pr = (url: string, fields: object = {}) => ({
  url,
  state: "open",
  fromBranch: true,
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

test("a pull request with no head branch, as one from a fork, sets no base", () => {
  const fromFork = pr("https://github.com/acme/app/pull/4", { head: undefined })
  expect(pullRequestBase([fromFork], "feat/above", ["https://github.com/acme/app"])).toBeNull()
})

test("a pull request only cited in the session sets no base, even from a branch of that name", () => {
  const cited = pr("https://github.com/acme/app/pull/4", { fromBranch: undefined })
  expect(pullRequestBase([cited], "feat/above", ["https://github.com/acme/app"])).toBeNull()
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
