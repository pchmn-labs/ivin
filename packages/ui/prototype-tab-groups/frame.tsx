import { RegistryProvider } from "@effect/atom-react";
import "@ivin/kit/theme/tokens.css";
import "@ivin/kit/theme/lit-edge.css";
import "@ivin/kit/theme/base.css";
import { TooltipProvider } from "@ivin/kit";
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "../src/app/app.tsx";
import { serverClientLayerAtom } from "../src/core/server-client.ts";
import { builtinPlugins } from "../src/core/test-builtin-plugins.ts";
import { syncLoops } from "../src/core/theme/sync-loops.ts";
import { CASES } from "./cases.ts";
import type { FromFrame, FromPage } from "./messages.ts";
import { VARIANTS } from "./variants.tsx";

const query = new URLSearchParams(location.search);
const theme = query.get("theme") === "dark" ? "dark" : "light";
const shown = CASES.find(({ id }) => id === query.get("case")) ?? CASES[0]!;
const server = shown.server(theme);
const tell = (message: FromFrame) => parent.postMessage(message, location.origin);

function Prototype() {
  const [{ v, run }, setMounted] = useState({ v: Number(query.get("v") ?? 1), run: 0 });
  useEffect(() => {
    const onMessage = (event: MessageEvent<FromPage>) => {
      if (event.source !== parent || typeof event.data.v !== "number") return;
      const { v: asked } = event.data;
      setMounted((last) => ({ v: asked, run: last.run + 1 }));
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);
  // A new entry each time, so the app removes the variant shown and adds this one.
  const plugins = useMemo(
    () => [
      // The variants draw the tab bar and the Sessions list in place of these two.
      ...builtinPlugins.filter(
        ({ manifest }) => manifest.id !== "default-tab-bar" && manifest.id !== "sessions",
      ),
      {
        manifest: { id: "sessions" },
        activate: (VARIANTS[v - 1] ?? VARIANTS[0]!).activate,
      },
    ],
    [v, run],
  );
  return <App plugins={plugins} />;
}

// The app first focuses its message box, where the picker's keys would be typed.
const dropFocus = (event: FocusEvent) => (event.target as HTMLElement).blur();
addEventListener("focusin", dropFocus, { once: true });
addEventListener("pointerdown", () => removeEventListener("focusin", dropFocus), true);

document.documentElement.dataset["theme"] = `forest-${theme}`;
syncLoops();
createRoot(document.getElementById("root")!).render(
  <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
    <TooltipProvider>
      <Prototype />
    </TooltipProvider>
  </RegistryProvider>,
);
tell({
  contents: {
    variants: VARIANTS.map(({ name }) => name),
    cases: CASES.map(({ id, label }) => ({ id, label })),
  },
});

// Keys pressed in the app reach the picker, which lives in the page around it.
addEventListener("keydown", (event) => {
  const target = event.target as HTMLElement;
  if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
  if (target.matches("input, textarea, select") || target.isContentEditable) return;
  tell({ key: event.key });
});

const appears = async (selector: string) => {
  for (;;) {
    const found = document.querySelector<HTMLElement>(selector);
    if (found !== null) return found;
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};
await appears("main");
for (const selector of shown.clicks ?? []) (await appears(selector)).click();
// The capture script waits for it.
document.documentElement.dataset["ready"] = "";
