---
name: triage
description: Move issues through a state machine of triage roles, categorise, verify, grill if needed, and rewrite each one into an agent-ready ticket.
disable-model-invocation: true
---

# Triage

Turn `needs-triage` issues into agent-ready tickets (`ready-for-agent`) or close them as `wontfix`. Use the tracker and label mapping from the repo's docs (defaults: states `needs-triage`, `ready-for-agent`, `wontfix`; categories `bug`, `enhancement`).

Every issue carries one category and one state. Treat unlabeled issues as `needs-triage`; flag conflicting states or unusual transitions before acting.

## Listing what needs attention

Query the tracker and show three buckets, oldest first, with counts and a one-line summary each:
1. **Unlabeled**
2. **`needs-triage`**
3. **Closed but still `needs-triage`** (stale label to remove)

## Triaging an issue

1. **Gather context.** Read the issue (body, comments, labels). If an earlier triage comment settled questions, resume from it and don't re-ask them. Explore the codebase using the domain glossary and ADRs. Search by domain concept for an existing implementation and for closed `wontfix` issues resembling this request; report what you found.
2. **Recommend.** Give your category and state recommendation with a brief codebase summary, then wait for direction.
3. **Verify the claim.** For bugs, reproduce from the issue's steps and report whether confirmed (with code path), failed, or missing detail.
4. **Grill (if needed).** If gaps remain, invoke `grilling` and `domain-modeling` to settle every open question in this session (updating `GLOSSARY.md` and ADRs inline). Park nothing unresolved on the issue.
5. **UI gate.** Before `ready-for-agent`, list anything the ticket adds on screen that neither the app, the design of record nor a prototype shows, agree on each (prototype or copy of existing UI), and record it on the ticket.
6. **Apply the outcome:**
   - `ready-for-agent`: rewrite the issue body in place following the repo's ticket template (with none, state current/desired behavior, key interfaces, testable acceptance criteria and out-of-scope — behavioral, no file paths or line numbers), then swap the state label. Post no comment.
   - `wontfix`: close with a one-line comment (where it already lives, or why it was rejected).
   - `needs-triage` (stopped with gaps): keep the label and record what was settled in a comment.

## Quick override

If the user asks directly to change an issue's state (e.g. "move #42 to ready-for-agent"), confirm the action and apply it without grilling; ask whether to rewrite the body as a ticket brief if skipping grilling.
