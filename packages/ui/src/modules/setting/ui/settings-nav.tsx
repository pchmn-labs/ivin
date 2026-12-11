import { useAtom, useAtomValue } from "@effect/atom-react"
import { AsyncResult } from "effect/reactivity"
import { useEffect, useRef, type KeyboardEvent } from "react"
import { IconButton } from "../../../core/components/button/button.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { Icon, isIconName, type IconName } from "../../../core/components/icon/icon.tsx"
import { ListRow } from "../../../core/components/list-row/list-row.tsx"
import { Text } from "../../../core/components/text/text.tsx"
import { useKeyHint } from "../../keybinding/hooks/use-key-hint.ts"
import { pluginStatusAtom } from "../../plugin/atoms/plugin-status.ts"
import { healthOf } from "../../plugin/rules/installed-plugins.ts"
import { connectionAtom } from "../../server/atoms/connection.ts"
import { settingsPageSectionsAtom, settingsSectionAtom } from "../atoms/settings-page.ts"
import { useOpenSettingsFile } from "../hooks/use-open-settings-file.ts"
import { SETTINGS_FILE } from "../rules/setting-message.ts"
import type { PageSection } from "../rules/settings-page-sections.ts"
import "./settings-nav.css"

const sectionIcons: Record<string, IconName> = {
  sessions: "chats",
  appearance: "palette",
  files: "files",
  views: "layout",
  keybindings: "keyboard",
  storage: "hard-drives",
  updates: "restore",
  commandLine: "terminal",
  installed: "puzzle-piece",
  trust: "shield-check",
}

const iconOf = (section: PageSection): IconName =>
  sectionIcons[section.key] ??
  (section.icon !== undefined && isIconName(section.icon) ? section.icon : "puzzle-piece")

const GROUPS = [
  { group: "app", label: "App" },
  { group: "plugins", label: "Plugins" },
] as const

const rowButtons = (list: HTMLElement) => [
  ...list.querySelectorAll<HTMLButtonElement>(".iv-list-row__main"),
]

export function SettingsNav({ onClose }: { onClose: () => void }) {
  const [selected, select] = useAtom(settingsSectionAtom)
  const sections = useAtomValue(settingsPageSectionsAtom)
  const list = useRef<HTMLUListElement>(null)
  const file = useOpenSettingsFile()
  const backHint = useKeyHint("Back to sessions", "settings.close")
  const connection = useAtomValue(connectionAtom)
  const statuses = useAtomValue(pluginStatusAtom)
  const pluginFailed =
    AsyncResult.isSuccess(statuses) &&
    statuses.value.some((status) => healthOf(status) === "failed")

  useEffect(() => {
    list.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus()
  }, [])

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
    const buttons = rowButtons(event.currentTarget)
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (index < 0) return
    event.preventDefault()
    const next = (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length
    select(sections[next]!.key)
    buttons[next]!.focus()
  }

  return (
    <nav className="iv-settings-nav" aria-label="Settings sections">
      <div className="iv-settings-nav__head">
        <IconButton
          icon="arrow-left"
          label="Back to sessions"
          tooltip={backHint}
          size="sm"
          onClick={onClose}
        />
        <h1 className="iv-settings-nav__title">Settings</h1>
      </div>
      <ul className="iv-settings-nav__list" ref={list} onKeyDown={onKeyDown}>
        {GROUPS.map(({ group, label }) => (
          <li key={group}>
            <p className="iv-settings-nav__group" id={`iv-settings-nav-${group}`}>
              {label}
            </p>
            <ul
              className="iv-settings-nav__group-list"
              aria-labelledby={`iv-settings-nav-${group}`}
            >
              {sections
                .filter((section) => section.group === group)
                .map((section) => (
                  <li key={section.key}>
                    <ListRow
                      leading={<Icon name={iconOf(section)} size={14} />}
                      title={section.title}
                      selected={section.key === selected}
                      onSelect={() => select(section.key)}
                      {...(section.key === "installed" &&
                        pluginFailed && {
                          meta: (
                            <span
                              className="iv-settings-nav__alert"
                              role="img"
                              aria-label="A plugin failed"
                            />
                          ),
                        })}
                    />
                  </li>
                ))}
            </ul>
          </li>
        ))}
      </ul>
      <div className="iv-settings-nav__foot">
        {file.failure !== null && (
          <ErrorMessage message={file.failure} onRetry={() => void file.open()} />
        )}
        <ListRow
          leading={<Icon name="brackets-curly" size={14} />}
          title="Open settings.json"
          onSelect={() => void file.open()}
          tooltip={{ text: SETTINGS_FILE, mono: true }}
        />
        {connection.state === "connected" && (
          <span className="iv-settings-nav__version" data-testid="server-version">
            <Text size="xs" tone="faint">
              {connection.text}
            </Text>
          </span>
        )}
      </div>
    </nav>
  )
}
