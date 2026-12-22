---
name: grilling
description: Grill the user relentlessly about a plan, decision, or idea. Use when the user wants to stress-test their thinking, or uses any 'grill' trigger phrases.
---

Interview the user until you reach a shared understanding. Map the problem as a **design tree** where each decision unblocks the ones that depend on it.

## How rounds work

- Before round 1, read what is already decided (repo docs, ADRs, earlier answers). Don't re-ask settled decisions unless new facts contradict or invalidate them — if so, name the decision and what changed.
- **Facts are your job; decisions are the user's.** Look up facts from the codebase or tools yourself (use a sub-agent only for wide searches); never ask the user for what you can check.
- Compute the **frontier**: all open decisions whose prerequisites are already settled. Ask the entire frontier in one round, and leave dependent questions for later rounds.
- Ask where the repo's docs specify (e.g. an interactive form). Otherwise, ask numbered questions in chat — plain language, max 3 short lines each with options and a one-line recommendation, worded so "yes" accepts your recommendation.

## Depth and completion

- **Light (default):** at most 2 rounds, asking only decisions expensive to reverse. Adopt your recommendations for the rest and list them as assumptions at the end.
- **Deep** (when requested): work the full design tree until the frontier is empty and nothing is silently assumed.
- **`go`:** when the user replies `go`, adopt your recommendations for all remaining open questions, list them as assumptions, and end the interview.

Do not act on the plan until the user confirms shared understanding (or replies `go`).
