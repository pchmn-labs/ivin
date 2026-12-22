---
name: domain-modeling
description: Build and sharpen a project's domain model. Use when discussing codebase terminology, writing or editing a GLOSSARY.md, or recording or editing an ADR.
---

# Domain Modeling

Actively sharpen the project's domain language and decisions as you design (merely reading `GLOSSARY.md` is not this skill).

## Files

Single-context repos use `GLOSSARY.md` and `docs/adr/` at the root. If `GLOSSARY-MAP.md` exists, it maps multiple contexts to their own `GLOSSARY.md` and `docs/adr/`. Create files lazily when the first term or ADR is ready.

## During the session

- **Challenge against the glossary:** flag immediately when the user's term conflicts with `GLOSSARY.md` or is vague/overloaded, and propose a canonical term.
- **Probe with concrete scenarios:** test edge cases to sharpen boundaries between concepts.
- **Cross-reference with code:** surface contradictions between how the user describes a rule and what the code does.
- **Update `GLOSSARY.md` inline:** capture resolved terms as they land, following [GLOSSARY-FORMAT.md](./GLOSSARY-FORMAT.md). Keep implementation details out of the glossary.
- **Offer ADRs sparingly:** follow [ADR-FORMAT.md](./ADR-FORMAT.md) — only when the decision is hard to reverse, surprising without context, and the result of a real trade-off.
