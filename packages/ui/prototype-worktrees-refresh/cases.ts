import type { FakeServer } from "../src/core/fake-server/types.ts";
import { message, serverWith, type Theme } from "./session.ts";

export interface Case {
  readonly id: string;
  readonly label: string;
  readonly server: (theme: Theme) => FakeServer;
  readonly clicks?: ReadonlyArray<string>;
}

const server = (theme: Theme) =>
  serverWith(theme, { title: "Fix the empty order list" }, [
    message("user", "The order list crashes when the first page is empty. Fix it."),
    message("assistant", "The list no longer crashes on an empty first page."),
  ]);

// `useDialog` reads the case from the page's address.
export const CASES: ReadonlyArray<Case> = [
  { id: "ready", label: "Up to date", server },
  { id: "fetching", label: "Fetching origin", server },
  { id: "offline", label: "Origin not reached", server },
  { id: "kept", label: "Kept after a deletion", server },
  { id: "kept-offline", label: "Kept, and origin not reached", server },
  { id: "many", label: "60 worktrees", server },
];
