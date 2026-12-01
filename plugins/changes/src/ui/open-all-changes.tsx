import {
  useCommandHandler,
  useOpenView,
  useSelectedSessionId,
  type NotifyOptions,
} from "@ivin/plugin-api/ui"

export function OpenAllChangesCommand({ notify }: { notify: (n: NotifyOptions) => void }) {
  const sessionId = useSelectedSessionId()
  const openView = useOpenView()
  useCommandHandler(
    "allChanges.open",
    () => {
      if (sessionId === null) return
      void openView(sessionId, "changes/all", {}).then(
        (failure) => failure && notify({ message: failure.text }),
      )
    },
    sessionId !== null,
  )
  return null
}
