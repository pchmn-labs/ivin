import type { FakeServer } from "../src/core/fake-server/types.ts";
import { serverWith, type Bar, type Theme } from "./session.ts";

export interface Case {
  // Its value in the page's address.
  readonly id: string;
  readonly label: string;
  readonly server: (theme: Theme) => FakeServer;
  // Selectors clicked in turn once the app shows, each as soon as it appears, such as to open a menu.
  readonly clicks?: ReadonlyArray<string>;
}

const waiting = { status: "waiting", waitingFor: "approval" } as const;
const working = { status: "working" } as const;
const failed = { status: "failed" } as const;
const codex = { harness: "codex" } as const;

const checkout = {
  group: "Checkout redesign",
  tabs: [
    { title: "Split the address form", ...working },
    { title: "Show the delivery date" },
    { title: "Keep the cart after sign-in", ...waiting },
  ],
};
const billing = {
  group: "Billing",
  tabs: [{ title: "Add a filter by month" }, { title: "Export invoices as CSV", ...failed }],
};

const usual: Bar = {
  selected: "Show the delivery date",
  entries: [{ title: "Fix the empty order list" }, checkout, { title: "Update the readme" }],
};
const LONG = "Move the order history to the new customer page and keep the old links working";

const CASE_BARS: ReadonlyArray<readonly [id: string, label: string, bar: Bar]> = [
  ["usual", "One group", usual],
  [
    "folded",
    "Folded groups",
    {
      selected: "Add a filter by month",
      entries: [
        { title: "Fix the empty order list" },
        { ...checkout, folded: true },
        { ...billing, folded: true },
        { title: "Update the readme" },
      ],
    },
  ],
  [
    "mixed",
    "One folded, one unfolded",
    {
      selected: "Add a filter by month",
      entries: [{ ...checkout, folded: true }, billing, { title: "Update the readme" }],
    },
  ],
  [
    "child",
    "Child session",
    {
      selected: "Fix the empty order list",
      entries: [
        { title: "Update the readme" },
        {
          group: "Fix the empty order list",
          tabs: [
            { title: "Fix the empty order list" },
            { title: "Review the order list fix", ...working, ...codex },
          ],
        },
      ],
    },
  ],
  [
    "long",
    "Long names",
    {
      selected: `${LONG}, step 1`,
      entries: [
        { group: LONG, tabs: [{ title: `${LONG}, step 1` }, { title: `${LONG}, step 2` }] },
        { group: `${LONG} too`, folded: true, tabs: [{ title: LONG, ...waiting }] },
        { title: "Update the readme" },
      ],
    },
  ],
  [
    "full",
    "Full bar",
    {
      selected: "Export invoices as CSV",
      entries: [
        { title: "Fix the empty order list" },
        checkout,
        billing,
        {
          group: "Search",
          folded: true,
          tabs: [
            { title: "Index the product names", ...working },
            { title: "Rank exact matches first", ...waiting },
            { title: "Search by reference", ...waiting },
            { title: "Forgive one typo", ...codex },
            { title: "Remember recent searches" },
            { title: "Empty result page" },
          ],
        },
        {
          group: "Upgrade",
          tabs: [{ title: "Move to React 20" }, { title: "Remove the old date library" }],
        },
        { title: "Update the readme" },
        { title: "Speed up the test run", ...codex },
      ],
    },
  ],
  ["cards", "Floating cards", { ...usual, layout: "panels" }],
];

export const CASES: ReadonlyArray<Case> = CASE_BARS.map(([id, label, bar]) => ({
  id,
  label,
  server: (theme) => serverWith(theme, bar),
}));
