import { Context, Stream } from "effect"

export interface ThemeFileText {
  // The file's name without `.json`.
  readonly id: string
  // Null when the file cannot be read.
  readonly text: string | null
}

export interface ThemeFilesService {
  // Every file of `~/.ivin/themes/`, when watched, then after each change of one.
  readonly contents: Stream.Stream<ReadonlyArray<ThemeFileText>>
}

export const ThemeFiles = Context.Reference<ThemeFilesService>("ivin/server/ThemeFiles", {
  defaultValue: () => ({ contents: Stream.make([]).pipe(Stream.concat(Stream.never)) }),
})
