# Screen designs: extensions

Part of [DESIGN.md](../../DESIGN.md). Covers plugins, trust sheets, and mini-apps.

## Plugins and trust

- A project's plugin that is new or changed asks for trust in an attention action sheet above the composer, one plugin at a time; until it is trusted, ivin keeps running the version trusted before. "Trust all changes" is full trust for the project and is not offered for a plugin whose declared permissions changed. Changes that ran under full trust are shown as a neutral sheet that never blocks the composer.
- A window that started with plugins off says why once, in a strip that stays until dismissed; it is not a notification.

## Mini-apps

- The Mini-apps page is a tab, opened from Project actions and the palette ("Mini-apps"); "Open mini-app…" in the palette opens one directly. It shows a card per mini-app, the project's first, then the user's (`~/.ivin/apps/`): icon, name, two lines of description, and a footer with the state and how it displays. A failed card takes a danger outline and an Output button; one waiting for trust a dashed `--iv-attention-outline` border. A card opens its mini-app on a click; its ⋯ menu starts, stops, restarts, shows the output in a panel docked at the bottom of the page, and for a project's mini-app lists the project's sessions for edit mode.
- A mini-app's page looks like ivin by default: `ivin app create` draws it with `@ivin/kit`, and the `ivin-app` skill's `STYLE.md` carries this file's rules for it. A mini-app made with `--bare` has a style of its own.
- A mini-app opens in its own tab, titled with its name, with its state as the tab's icon. Its page shows in the tab when it runs; while it waits for trust, the tab shows the attention sheet in its place, listing what it may ask of ivin; when it failed, the error with Retry and its output.
