---
name: launch-ivin
description: Launch ivin to show it to the user or to screenshot it yourself. Use when running or screenshotting ivin, checking a change in the real app, or showing a UI change in a pull request.
---

# Launch ivin

## The user sees it

Run `pnpm dev` in the background, then tell the user the app is up so they switch to it themselves. It keeps its own data (`ivin-dev`, `~/.ivin-dev`) and starts empty: it never shows the installed app's sessions.

To try a session by hand, open `ivin-playground`, a folder beside the main checkout, as the project (`git init` it when missing). A session runs a real agent in its project folder, leaving its files and its Claude Code history there, so the playground keeps them out of the ivin repo.

## You see it

Run `pnpm --filter @ivin/desktop shot <scenario>...` with the scenarios of the area you changed (5 to 20 s each). Each scenario, one file in `apps/desktop/scripts/shot/scenarios/`, launches its own app on a session of a trusted project and writes one window-only PNG per step in `apps/desktop/shots/`, at full resolution, named `<scenario>-<step>-<name>.png`. It prints the path of each one's reduced copy, in `apps/desktop/shots/small/` under the same name. An unknown name prints the list of scenarios. With no name, `shot` plays them all, in about 45 s.

A failed scenario leaves the others' captures, prints its error and its window as `<scenario>.failed.png`, and `shot` exits non-zero.

Read the reduced copies, one at a time.

To look closely at a spacing or a colour, crop the full-resolution capture with `sips --cropToHeightWidth <h> <w> --cropOffset <y> <x> <png> --out <out.png>` and enlarge the crop with `sips -z <h> <w> <out.png>`. Python has no PIL here.

To see another state, add a step to the scenario of its area, or a scenario to the list in `apps/desktop/scripts/shot.ts` when no area fits; `apps/desktop/scripts/shot/app.ts` and the helpers of `apps/desktop/e2e/` drive the window. A scenario's message picks its agent turn by its text (`demoShotTurnFor`). Each capture waits for the window's transitions to end, so a step waits for the state it shows, never for a fixed time.

## In a pull request

A pull request that changes what the user sees shows it in one or two captures. When no step of `shot` shows the change, add one that does. Read the captures before the commit: they catch what the browser tests miss (a wrapped badge, a nameless row). When the work fixes something the user pointed at in a screenshot, show them the new capture and wait for their approval before the commit.

Run `.agents/skills/launch-ivin/pr-shots.sh <png>...` from the branch with the chosen full-resolution PNGs, without reading them again. It pushes them to `pr-screenshots`, a branch that holds only screenshots and is never merged, and prints the Markdown to paste into the body's Screenshots section.

## Other tools

Only `shot` captures the window: `screencapture` shows the wallpaper and `osascript` fails, because the terminal has neither the Screen Recording nor the Accessibility permission. `pnpm package` takes minutes and belongs to the e2e tests.
