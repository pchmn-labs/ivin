import type { ReactElement } from "react"
import { ContextMenu } from "@ivin/kit"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { copyImage } from "../../../shared/adapters/clipboard.ts"

export function ImageContextMenu({ src, children }: { src: string; children: ReactElement }) {
  return (
    <ContextMenu
      items={[
        {
          label: "Copy image",
          onSelect: () =>
            void copyImage(src).catch(() =>
              notify({ message: "The image could not be copied to the clipboard." }),
            ),
        },
      ]}
    >
      {children}
    </ContextMenu>
  )
}
