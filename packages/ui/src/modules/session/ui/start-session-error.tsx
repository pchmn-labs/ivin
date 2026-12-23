import { useAtomValue } from "@effect/atom-react"
import { ErrorMessage } from "@ivin/kit"
import { startSessionFailureAtom } from "../atoms/start-session-failure.ts"
import { useStartSession } from "../hooks/use-start-session.ts"
import "./start-session-error.css"

export function StartSessionError({ projectPath }: { projectPath: string }) {
  const failed = useAtomValue(startSessionFailureAtom)
  const startSession = useStartSession()
  if (failed === null || failed.projectPath !== projectPath) return null
  const { failure, parentSessionId } = failed
  return (
    <div className="iv-start-session-error">
      <ErrorMessage
        message={failure.text}
        {...(failure.retryable && {
          onRetry: () =>
            void startSession(projectPath, {
              ...(parentSessionId !== undefined && { parentSessionId }),
            }),
        })}
      />
    </div>
  )
}
