import { Effect, PubSub, Stream } from "effect"
import { ThemeRpcs, type UserTheme } from "@ivin/contracts/theme"

export const fakeThemeSlice = () => {
  let current: ReadonlyArray<UserTheme> = []
  const changes = Effect.runSync(PubSub.unbounded<ReadonlyArray<UserTheme>>())
  return {
    group: ThemeRpcs,
    handlers: ThemeRpcs.of({
      "theme.watch": () =>
        Stream.unwrap(
          Effect.map(PubSub.subscribe(changes), (subscription) =>
            Stream.make(current).pipe(Stream.concat(Stream.fromSubscription(subscription))),
          ),
        ),
    }),
    controls: {
      // Streams the user's themes to `theme.watch`, as after a change in the folder.
      setUserThemes: (next: ReadonlyArray<UserTheme>) => {
        current = next
        Effect.runSync(PubSub.publish(changes, next))
      },
    },
  }
}
