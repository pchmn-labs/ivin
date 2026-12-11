---
name: to-tickets
description: Break a plan, spec, or the current conversation into a set of tracer-bullet tickets, each declaring its blocking edges, published to the configured tracker with native blocking links where it has them.
disable-model-invocation: true
---

# To Tickets

Break a plan, spec, or conversation into a set of **tickets**: tracer-bullet vertical slices, each declaring the tickets that **block** it.

The issue tracker and triage label vocabulary should have been provided to you. If not, tell the user to run `/setup-matt-pocock-skills`.

## Process

### 1. Gather context

Work from whatever is already in the conversation context. If the user passes a reference (a spec path, an issue number or URL) as an argument, fetch it and read its full body and comments.

### 2. Explore the codebase (optional)

If you have not already explored the codebase, do so to understand the current state of the code. Ticket titles and descriptions should use the project's domain glossary vocabulary, and respect ADRs in the area you're touching.

Look for opportunities to prefactor the code to make the implementation easier. "Make the change easy, then make the easy change."

### 3. Draft vertical slices

Break the work into **tracer bullet** tickets.

<vertical-slice-rules>

- Each slice cuts a narrow but COMPLETE path through every layer (schema, API, UI, tests): vertical, NOT a horizontal slice of one layer
- A completed slice is demoable or verifiable on its own
- Each slice is sized to fit in a single fresh context window
- Any prefactoring should be done first
- A ticket needs a validated prototype when it adds something the user sees or operates that neither the repo's design of record nor the app shows yet: a control, a screen state, or a piece of information on screen. Restyling, relabelling, or reusing a component where the design of record already places it needs none. In the quiz, ask the user when its prototype is made: now, on the ticket's branch, or at implementation. The ticket says it on one line: `Prototype: on branch <branch>` or `Prototype: at implementation`

</vertical-slice-rules>

Give each ticket its **blocking edges**: the other tickets that must complete before it can start. A ticket with no blockers can start immediately.

Two tickets that will change the same modules also get an edge, even when neither needs the other's behaviour: built at the same time, the second ends in a merge conflict. Make the one that should land first block the other, and say which modules they share.

**Wide refactors are the exception to vertical slicing**: a mechanical change that breaks call sites across the whole codebase is sequenced expand, migrate in batches, contract, each step its own ticket blocked by the previous one.

### 4. Quiz the user

Present the proposed breakdown as a numbered list. For each ticket, show:

- **Title**: short descriptive name
- **Blocked by**: which other tickets (if any) must complete first
- **What it delivers**: the end-to-end behaviour this ticket makes work

Ask the user:

- Does the granularity feel right? (too coarse / too fine)
- Are the blocking edges correct: does each ticket only depend on tickets that genuinely gate it or change the same modules?
- Should any tickets be merged or split further?

Iterate until the user approves the breakdown.

### 5. Publish the tickets to the configured tracker

Publish one issue per approved ticket through the tracker doc, in dependency order (blockers first) so each ticket's blocking edges can reference real identifiers. Use the tracker's native blocking relationship where it has one; otherwise put a "Blocked by" line in the body. If the source was an existing issue, make each ticket its sub-issue. Create each issue with the `ready-for-agent` triage label and its category label (`bug` or `enhancement`) unless instructed otherwise; the tickets are agent-grabbable by construction.

The body follows the ticket template the tracker doc names. With none, it says what the ticket makes work end to end, from the user's side, and lists its acceptance criteria.

Work the **frontier**: any ticket whose blockers are all done. For a purely linear chain that means top to bottom.

A ticket whose prototype is made now gets its branch right after it is published, since the branch name may need the ticket's number: cut it as the repo's Branching convention says, ask the user to run `/prototype` on it, commit the prototype with the chosen variant without promoting it into the code, push the branch, and write its name on the ticket's `Prototype:` line.

Do NOT close or modify any parent issue.

Avoid specific file paths or code snippets: they go stale fast. Exception: if a prototype produced a snippet that encodes a decision more precisely than prose can (state machine, reducer, schema, type shape), inline it and note briefly that it came from a prototype. Trim to the decision-rich parts, not a working demo, just the important bits.
