# Comparing the performance of two versions

`pnpm bench <before> <after>` takes two git refs (a commit, a branch or a tag), builds the packaged app of each, runs the same measures on both and prints one table. It runs on macOS only, on demand, and takes about half an hour. Leave the computer alone meanwhile: other work adds to the spread between runs, which hides small differences.

```
pnpm bench main HEAD
pnpm bench main HEAD --only sessions   # one or more of speed, idle, sessions, memory
pnpm bench main HEAD --profile         # also records Chrome traces
```

Only committed code is built. `pnpm test:perf` is something else: it checks that the interface stays above a frame rate, on one version.

## Reading the table

Each value is the median of several runs. The spread is the widest gap between two runs of the same version. For `speed`, the 2 slowest of 10 runs are left out first, since another program can only slow a run down. A difference within the spread is shown as `noise`; run the bench again before relying on one that is barely above it. A measure marked `exact` is counted once and has no spread. `% of a core` can go above 100 for a process with several threads.

| Measures | What runs |
|---|---|
| `speed` | A launch to the sessions shown, opening a session of 30,000 events, switching tabs, and sending a message to its first token shown. |
| `idle` | Both apps open side by side with no session working. |
| `sessions` | With 41 sessions open: none working, 1 shown session streaming, and 20 sessions streaming while another one is shown, with nothing else touching the window. Then 1, 10, 20 and 40 sessions streaming while the bench types and switches tabs ("in use"). |
| `memory` | The renderer's heap after closing 12 sessions, then after closing their project. |

The size of the app is always measured. The bench fails when a stored transcript misses part of what its agent sent.

## Traces

`--profile` records one trace per version for each of the three `sessions` scenarios with nothing else touching the window, after the measures, so recording does not change the figures. The files are in `apps/desktop/bench-traces/`, which git ignores: load one in the Performance panel of Chrome DevTools.

## What it does not measure

- Energy, and anything only a visible window costs, such as blur: the window stays hidden.
- Real agents. Fake `claude`, `opencode` and `agy` commands answer at a fixed pace, and only the Claude Code one runs sessions.
- Short-lived processes ivin starts, such as `git`, and the agents themselves: only ivin's own processes are counted.
- A frame rate above the screen's refresh rate.

## What it leaves behind

Everything a run makes is in one folder, `/private/tmp/ivin-bench-…`: the two worktrees, the generated profiles, and a home folder of its own, so it never reads your ivin data or agent accounts. The folder, the worktrees and the processes are removed at the end, when a measure fails and when you stop the run with Ctrl+C. Only a run killed with `kill -9` leaves them.
