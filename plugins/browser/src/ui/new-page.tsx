import {
  useCommandHandler,
  useOpenView,
  useSelectedSessionId,
  type NotifyOptions,
} from "@ivin/plugin-api/ui"

export function NewPageCommand({ notify }: { notify: (n: NotifyOptions) => void }) {
  const sessionId = useSelectedSessionId()
  const openView = useOpenView()
  useCommandHandler(
    "browser.newPage",
    () => {
      if (sessionId === null) return
      void openView(sessionId, "browser/page", { url: "", blankId: crypto.randomUUID() }).then(
        (failure) => failure && notify({ message: failure.text }),
      )
    },
    sessionId !== null,
  )
  return null
}
