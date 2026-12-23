import type { UiPlugin } from "@ivin/plugin-api/ui";
import { GroupedTabBar } from "./bar.tsx";
import { resetGroups } from "./groups.ts";
import { GroupedSessions } from "./list.tsx";
import type { Look } from "./look.ts";
import "./variants.css";

export interface Variant {
  readonly name: string;
  // Adds the variant to the app, as a plugin does.
  readonly activate: UiPlugin;
}

const variant = (name: string, look: Look): Variant => {
  const Bar = () => <GroupedTabBar look={look} />;
  const Sessions = () => <GroupedSessions look={look} />;
  return {
    name,
    activate: (ctx) => {
      resetGroups();
      ctx.slots.add("tabBar.body", Bar);
      ctx.slots.add("sidebar.panel", Sessions, {
        name: "panel",
        title: "Sessions",
        order: -3,
        icon: "chats",
        command: "sidebar.showSessions",
      });
    },
  };
};

export const VARIANTS: ReadonlyArray<Variant> = [
  variant("Soft chip", "soft-chip"),
  variant("Chip", "chip"),
  variant("Soft", "soft"),
];
