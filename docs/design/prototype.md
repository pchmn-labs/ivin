# Prototypes

How a UI prototype is built in ivin, whichever prototype skill is installed. These rules come from the corrections prototypes needed most often.

## The page

- A prototype is a page of its own, `packages/ui/prototype.html`, with its code in `packages/ui/src/prototype/`. The app's own files stay as they are until a variant is chosen.
- Start the server yourself with `pnpm --filter @ivin/ui dev --port <free port>`, since `pnpm dev` holds port 5173. Then open the page for the user.

## It looks like the app

- Import `tokens.css`, `lit-edge.css` and `base.css` from `@ivin/kit/theme/`, as `packages/ui/src/app/main.tsx` does, and build with the components of `@ivin/kit` and `packages/ui/src/core/components/`. Draw a control by hand only when neither has it.
- Draw what surrounds the element (sidebar, tabs, transcript, composer) as the app shows it today, not from memory or from an old prototype. Take a capture of that screen with the `launch-ivin` skill and compare it with the prototype before showing it: backgrounds, borders, icons, sizes.

## The variants

- To change an element the app already has, the first variant is the current one, and the others change only what the user questioned. Different directions are for a new element, or when the user asks for them.
- No helper text, badge or extra information the request does not need. When a variant needs a sentence to be understood, change the variant.
- Each variant can show the cases that decide between them: long text, many items, a narrow window, light and dark themes, and what else can be open at the same place.

## Before showing it

Zoom in on a capture of each variant and fix what is off: icons and text not centred on each other, uneven spacing, an element that moves or changes size on hover, selection or edit.
