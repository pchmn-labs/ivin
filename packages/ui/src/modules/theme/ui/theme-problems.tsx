import { useAtomValue } from "@effect/atom-react"
import { Icon } from "@ivin/kit"
import { Text } from "../../../core/components/text/text.tsx"
import "../../setting/ui/settings-file-problem.css"
import { themeMessagesAtom } from "../atoms/themes.ts"

export function ThemeProblems() {
  const messages = useAtomValue(themeMessagesAtom)
  if (messages.length === 0) return null
  return (
    <div className="iv-settings-file-problem" role="alert">
      <span className="iv-settings-file-problem__icon">
        <Icon name="circle-alert" size={14} />
      </span>
      <div className="iv-settings-file-problem__body">
        {messages.map((message) => (
          <Text key={message}>{message}</Text>
        ))}
      </div>
    </div>
  )
}
