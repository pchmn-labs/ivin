// What the page and the app in its frame send each other.
export interface FrameContents {
  readonly variants: ReadonlyArray<string>;
  readonly cases: ReadonlyArray<{ readonly id: string; readonly label: string }>;
}
export type FromFrame = { readonly contents: FrameContents } | { readonly key: string };
// The frame mounts the variant again on each message, also when it is the one shown.
export interface FromPage {
  readonly v: number;
}
