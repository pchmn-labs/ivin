import type { Session } from "@ivin/contracts/session";
import { defaultSettings, type Settings } from "@ivin/contracts/setting";
import { DateTime } from "effect";
import { makeFakeServer } from "../src/core/fake-server-client.ts";
import { makeTestSession } from "../src/core/test-session.ts";
import { seedGroups } from "./groups.ts";

export type Theme = "light" | "dark";
type Open = Pick<Session, "title"> & Partial<Session>;
export interface Bar {
  readonly entries: ReadonlyArray<
    Open | { readonly group: string; readonly folded?: boolean; readonly tabs: ReadonlyArray<Open> }
  >;
  // The title of the session on screen.
  readonly selected: string;
  readonly layout?: Settings["window"]["layout"];
}

const PROJECT = "/dev/shop";

export const serverWith = (theme: Theme, { entries, selected, layout = "plane" }: Bar) => {
  const now = Date.now();
  const at = DateTime.makeUnsafe(now);
  const server = makeFakeServer({ project: { path: PROJECT, name: "shop", lastOpenedAt: at } });
  let count = 0;
  const add = (open: Open) => {
    const id = `s${++count}`;
    server.sessions.set(
      id,
      makeTestSession({
        projectPath: PROJECT,
        statusChangedAt: at,
        lastActivityAt: at,
        ...open,
        id,
      }),
    );
    server.seedItems(
      id,
      [
        { role: "user" as const, text: `${open.title}.` },
        { role: "assistant" as const, text: "I read the code first, then I write the change." },
      ].map((message, position) => ({
        type: "message" as const,
        ...message,
        images: [],
        steer: false,
        id: `${id}-${position}`,
        sessionId: id,
        position,
        at: now - 60_000,
      })),
    );
    server.openTab(id);
    return id;
  };
  const groups: Array<{ name: string; folded: boolean; keys: ReadonlyArray<string> }> = [];
  for (const entry of entries) {
    if ("group" in entry)
      groups.push({ name: entry.group, folded: entry.folded ?? false, keys: entry.tabs.map(add) });
    else add(entry);
  }
  seedGroups(groups);
  const shown = [...server.sessions.values()].find(({ title }) => title === selected);
  if (shown === undefined) throw new Error(`No session titled ${selected}`);
  server.openTab(shown.id);
  server.setUserSettings({
    settings: {
      ...defaultSettings,
      window: { ...defaultSettings.window, colorScheme: theme, layout },
    },
    problem: null,
  });
  return server;
};
