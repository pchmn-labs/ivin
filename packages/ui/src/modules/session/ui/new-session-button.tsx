import { IconButton, type IconProps } from "@ivin/kit"
import { useStartSession } from "../hooks/use-start-session.ts"

export function NewSessionButton({
  projectPath,
  icon,
  size,
  after,
}: {
  projectPath: string
  icon: IconProps["name"]
  size?: "sm" | "md"
  after?: string | undefined
}) {
  const startSession = useStartSession()
  return (
    <IconButton
      icon={icon}
      label="New session"
      tooltip="New session"
      {...(size && { size })}
      onClick={() => void startSession(projectPath, { after })}
    />
  )
}
