import type * as ReactModule from "react"
import type { ComponentType } from "react"
import { vi } from "vitest"

type Loaded = { default: ComponentType<any> }

// React reads a thenable that calls back at once without suspending.
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof ReactModule>()
  return {
    ...react,
    lazy: (load: () => Promise<Loaded>) => {
      let loaded: Loaded | undefined
      let loading: Promise<Loaded> | undefined
      const start = () => (loading ??= load().then((m) => (loaded = m)))
      void start().catch(() => {})
      return react.lazy(
        () =>
          ({
            // oxlint-disable-next-line unicorn/no-thenable
            then: (resolve: (m: Loaded) => void, reject: (e: unknown) => void) => {
              if (loaded) resolve(loaded)
              else start().then(resolve, reject)
            },
          }) as Promise<Loaded>,
      )
    },
  }
})

// Base UI unmounts an exiting popup only once its animations end.
const style = document.createElement("style")
style.textContent =
  "*, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important; animation-duration: 0s !important; animation-delay: 0s !important; }"
document.head.append(style)
