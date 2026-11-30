import { Context, type Effect } from "effect"

export class OpenTerminals extends Context.Service<
  OpenTerminals,
  {
    // Whether a terminal is open in the folder or inside it.
    readonly isOpenIn: (folder: string) => Effect.Effect<boolean>
  }
>()("ivin/server/OpenTerminals") {}
