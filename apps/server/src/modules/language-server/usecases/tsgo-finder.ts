import { Context, type Effect } from "effect"

export type TsgoSearch =
  | {
      readonly _tag: "found"
      readonly command: string
      // The folder that holds the `node_modules` it was found in, or the repository's root for one on `PATH`.
      readonly root: string
      readonly version: string | null
      // ivin's own tsgo, used because the project has none installed.
      readonly bundled: boolean
    }
  | { readonly _tag: "none" }

export class TsgoFinder extends Context.Service<
  TsgoFinder,
  {
    // Looks from `file`'s folder up to its repository's root, or `boundary` outside a repository.
    readonly find: (file: string, boundary: string) => Effect.Effect<TsgoSearch>
  }
>()("ivin/server/TsgoFinder") {}
