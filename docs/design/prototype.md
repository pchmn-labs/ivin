# Prototypes

What the user expects of a UI prototype, whichever prototype skill is installed.

- It is a separate web page, which you serve and open for the user. The app's own code does not change until they choose a variant.
- It looks like ivin today: its real theme and components.
- No slop in its text: no marketing phrases, no sentences that say nothing, no information the user of the screen does not need.
- Alignment and spacing are right before the user sees it: check them on a zoomed capture, since this is what they correct most often.
- Show the cases that could change the choice, such as long text or a narrow window.
- A starter exists: copy `packages/ui/prototype-starter/` to `packages/ui/prototype-<slug>/` and write your variants in `variants.tsx` and what they show in `cases.ts`; `pnpm vp dev packages/ui/prototype-<slug>` serves it, and `pnpm --filter @ivin/ui shot prototype-<slug>` captures every variant in every case.
- A variant can also replace a part of the app from its own folder, for example by leaving a built-in plugin out in `frame.tsx`, or by pointing an import of the app to your file in `vite.config.ts`.
