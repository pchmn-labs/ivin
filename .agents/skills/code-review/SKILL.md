---
name: code-review
description: "Find what the changes since a fixed point (commit, branch, tag, or merge-base) would break once merged: bugs, regressions, drift from the ticket. One sub-agent with a fresh context reviews the diff and verifies each finding before reporting it. Use when the user wants to review a branch, a PR, work-in-progress changes, or asks to \"review since X\"."
---

Find what the diff between `HEAD` and a fixed point would break once merged. Style is the linter's job.

1. **Fixed point**: the one the user gave; ask if there is none. Stop when `git diff <fixed-point>...HEAD` is empty or touches only docs. Config is reviewed, since it can break the build.
2. **Ticket**: the issue the commits reference, or a path the user passed. With none, skip the ticket check without asking.
3. **Spawn one sub-agent** with a fresh context, on this session's model, or on a lighter one for a diff under about 150 lines that changes no contract, plugin API, migration or concurrency. Give it the diff command, the commit list, the ticket and `docs/agents/review.md`. Its brief:
   - Look for bugs, regressions in what depends on the change (callers, contracts, the plugin API, stored data), drift from the ticket (missing, built wrong, or added unasked), and the risks in the review notes. A control, a screen state or on-screen information that neither the design of record nor the ticket's prototype shows is a finding: "UI built without a validated prototype".
   - Then read each changed function once more for what a first reading misses:
     - **Time**: what if the state it read changes during an `await`, or a second call, a stop or a late answer arrives while it runs?
     - **Failure**: on an error, a timeout or a partial answer, does it report success or an empty result, leave a caller waiting, or leave a process, a connection or a lock behind?
     - **Scope**: is each key, lookup and permission check narrow enough, or does it also match another project, session, turn or item?
     - **Trust**: what can input from outside (an agent, a plugin, a web page, a child process) reach by getting around a check?
     - **Limits**: empty, exactly at the limit, just past it.
   - Each finding gives the file and line and the concrete input or sequence of events that breaks. Confirm it by reading the code; drop what does not hold, and mark as plausible what can be neither confirmed nor ruled out.
   - The caller already runs the linter, the type-checker and the tests. Run one test file only when reading cannot settle a finding.
   - Do not invoke `/code-review` or spawn other agents.
4. **Report** the findings, worst first, or say in one line that none survived.
