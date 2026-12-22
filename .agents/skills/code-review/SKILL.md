---
name: code-review
description: "Find what the changes since a fixed point (commit, branch, tag, or merge-base) would break once merged: bugs, regressions, drift from the ticket. One Opus sub-agent with a fresh context reviews the diff and verifies each finding before reporting it. Use when the user wants to review a branch, a PR, work-in-progress changes, or asks to \"review since X\"."
---

Find what the diff between `HEAD` and a fixed point would break once merged. Style is the linter's job.

1. **Fixed point**: the one the user gave (a SHA, branch, tag, `main`); ask if there is none. Stop when it does not resolve or `git diff <fixed-point>...HEAD` is empty. A diff of docs only gets no review: say so and stop. Config is reviewed, since it can break the build.
2. **Ticket**: the issue the commits reference, fetched through the tracker doc, or a path the user passed. With none, skip the ticket check; do not ask the user for one.
3. **Spawn one sub-agent** on Opus (`model: "opus"` in Claude Code), whatever model this session runs on, with a fresh context. Give it the diff command, the commit list, the ticket, and the review notes the repo keeps (`docs/agents/review.md`, `CODING_STANDARDS.md`) when they exist. Its brief:
   - Look for bugs, regressions in what depends on the change (callers, contracts, public and plugin APIs, stored data), drift from the ticket (missing, built wrong, or added unasked), and the risks in the review notes. UI that neither the app, the design of record, the ticket nor its prototype shows or describes is a finding: "UI the user has not seen or agreed to".
   - Then read each changed function once more for what a first reading misses:
     - **Time**: what if the state it read changes while it waits, or a second call, a stop or a late answer arrives while it runs?
     - **Failure**: on an error, a timeout or a partial answer, does it report success or an empty result, leave a caller waiting, or leave a process, a connection or a lock behind?
     - **Scope**: is each key, lookup and permission check narrow enough, or does it also match another user, project, session or item?
     - **Trust**: what can input from outside (a user, a web page, a plugin, another process) reach by getting around a check?
     - **Limits**: empty, exactly at the limit, just past it.
   - Each finding gives the file and line and the concrete input or sequence of events that breaks. Confirm it by reading the code, or by running it when that is cheap; drop what does not hold, and mark as plausible what can be neither confirmed nor ruled out.
   - Do not invoke `/code-review` or spawn other agents.
4. **Report** the findings, worst first, or say in one line that none survived.
