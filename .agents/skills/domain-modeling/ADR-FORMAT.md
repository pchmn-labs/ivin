# ADR Format

ADRs live in `docs/adr/` as `NNNN-slug.md` (increment the highest existing number). Create the folder lazily.

## Template

```md
# {Plain-language title stating the decision}

{1–3 sentences: context, decision, and why.}
```

State the **decision**, not an inventory of current items or counts that go stale as the code grows. Use plain words and glossary terms so a newcomer understands the title without opening the file.

Include optional sections only when they add real value:
- **Considered Options**: rejected alternatives worth remembering
- **Consequences**: non-obvious downstream effects
- **Revisit if**: the concrete event that would reopen the decision

## Editing

Code is the source of truth for *what*; an ADR records *why* and reads as one current decision (no "Amendment" sections; `git log` keeps history):
- **Extended or sharpened:** rewrite in place.
- **Reversed:** write a new ADR noting the dropped approach in Considered Options, and delete the old ADR.
- **Fails the bar below:** delete it.

## When to write an ADR

All three must hold:
1. **Hard to reverse** (a choice undone in one PR fails this).
2. **Surprising without context** (a future reader would ask "why this way?").
3. **A real trade-off** among genuine alternatives (architectural shape, context boundaries, high-lock-in tech, deliberate deviations from the obvious path, or external constraints invisible in code).
