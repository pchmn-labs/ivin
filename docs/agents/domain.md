# Domain Docs

Before exploring an area, read `GLOSSARY.md` and the ADRs in `docs/adr/` that touch it. A concept the glossary lacks is either a term ivin does not use, or a gap for `/domain-modeling`.

## When a change runs into an ADR

An ADR binds its decision: the title and the sentence that states it. How the code carries it out (a name, a number, a list of cases) belongs to the code, so changing it is no collision: fix or drop the ADR's sentence in the same change.

Sort a collision with the decision before you raise it:

- **It reverses the decision**, or brings back an option the ADR rejected: surface it before writing code, and wait for the user.

  > _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_

- **It extends what the ADR describes** (one more case of the decision itself, not a detail of how the code carries it out) and the user asked for it: the request is the new decision. Rewrite the ADR in the same change, per `/domain-modeling`'s ADR format, and name it in one line of your reply.
- **Keeping the decision would take a workaround**, or what it rests on has changed (its **Revisit if** line is met, or a fact it states no longer holds): surface it like a reversal, naming what keeping it costs or what changed. Never work around an ADR without saying so.
- **Your own choice would break it**, keeping it costs nothing, and nothing in the request asks for that: follow the ADR.
