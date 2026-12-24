import { ThemeRpcs, type UserTheme } from "@ivin/contracts/theme"
import { Effect, Stream } from "effect"
import { AsyncResult, Atom } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { settingsAtom, settingsLoadedAtom } from "../../setting/atoms/settings.ts"
import { themeChoices, themeMessages, themesCss } from "../rules/chosen-themes.ts"

const watchedThemesAtom = serverRuntime
  .atom(Stream.unwrap(Effect.map(rpcClient(ThemeRpcs), (client) => client["theme.watch"]())))
  .pipe(Atom.keepAlive)

const noThemes: ReadonlyArray<UserTheme> = []

export const userThemesAtom = Atom.readable((get) => {
  const result = get(watchedThemesAtom)
  return AsyncResult.isSuccess(result) ? result.value : noThemes
})

const loadedAtom = Atom.readable(
  (get) => get(settingsLoadedAtom) && AsyncResult.isSuccess(get(watchedThemesAtom)),
)

export const themeChoicesAtom = Atom.readable((get) => {
  const user = get(userThemesAtom)
  return {
    dark: themeChoices("dark", user),
    light: themeChoices("light", user),
    any: themeChoices(null, user),
  }
})

export const themeMessagesAtom = Atom.readable((get) =>
  get(loadedAtom) ? themeMessages(get(settingsAtom).window, get(userThemesAtom)) : [],
)

// Null until the settings and the theme files are read.
export const themesCssAtom = Atom.readable((get) =>
  get(loadedAtom) ? themesCss(get(settingsAtom).window, get(userThemesAtom)) : null,
)
