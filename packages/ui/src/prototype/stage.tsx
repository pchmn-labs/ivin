import { type ComponentType } from "react"
import { IconButton } from "../core/components/button/button.tsx"
import { Icon, type IconName } from "../core/components/icon/icon.tsx"
import { ListRow } from "../core/components/list-row/list-row.tsx"
import { Select } from "../core/components/select/select.tsx"
import { Text } from "../core/components/text/text.tsx"
import { SettingRow } from "../modules/setting/ui/setting-row.tsx"
import "../modules/setting/ui/settings-nav.css"
import "../modules/setting/ui/settings-page.css"
import { PLACES, useRules, type Place, type RulesModel } from "./model.ts"

export interface Variant {
  readonly name: string
  readonly Body: ComponentType<{ readonly model: RulesModel }>
}

const APP: ReadonlyArray<readonly [string, IconName]> = [
  ["Sessions", "chats"],
  ["Appearance", "palette"],
  ["Files", "files"],
  ["Views", "layout"],
  ["Keybindings", "keyboard"],
  ["Storage", "hard-drives"],
  ["Updates", "restore"],
  ["Command line", "terminal"],
]
const PLUGINS: ReadonlyArray<readonly [string, IconName]> = [
  ["Installed", "puzzle-piece"],
  ["Trust", "shield-check"],
  ["GitHub", "github"],
  ["Browser", "globe"],
]

export function Stage({ variant }: { variant: Variant }) {
  const model = useRules()
  const Body = variant.Body
  return (
    <div className="proto-window">
      <aside className="proto-sidebar">
        <div className="proto-topbar">
          <span className="proto-lights">
            <i />
            <i />
            <i />
          </span>
        </div>
        <div className="iv-settings-nav">
          <div className="iv-settings-nav__head">
            <IconButton icon="arrow-left" label="Back to sessions" size="sm" />
            <h1 className="iv-settings-nav__title">Settings</h1>
          </div>
          <div className="iv-settings-nav__list">
            {(
              [
                ["App", APP],
                ["Plugins", PLUGINS],
              ] as const
            ).map(([group, sections]) => (
              <div key={group}>
                <p className="iv-settings-nav__group">{group}</p>
                <ul className="iv-settings-nav__group-list">
                  {sections.map(([title, icon]) => (
                    <li key={title}>
                      <ListRow
                        leading={<Icon name={icon} size={14} />}
                        title={title}
                        selected={title === "Browser"}
                        onSelect={() => {}}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="iv-settings-nav__foot">
            <ListRow
              leading={<Icon name="brackets-curly" size={14} />}
              title="Open settings.json"
              onSelect={() => {}}
            />
            <div className="iv-settings-nav__version">
              <Text size="xs" tone="faint">
                ivin 0.1.0-beta.2
              </Text>
            </div>
          </div>
        </div>
      </aside>
      <main className="proto-main">
        <div className="proto-dragbar" />
        <div className="iv-settings-page">
          <section className="iv-settings-page__column">
            <h2 className="iv-settings-page__title">Browser</h2>
            <Text tone="muted">Settings of the Browser plugin.</Text>
            <ul className="iv-settings-page__list">
              <SettingRow
                title="Open web links in"
                description="Where a web link clicked in ivin opens: a pull request on a session's card, a link in an answer or in the terminal. ivin opens it beside the session's chat; ⌘-click opens it in the other place."
                below={<Path path="browser.openLinksIn" />}
                control={
                  <Select
                    label="Open web links in"
                    value={model.openLinksIn}
                    options={PLACES}
                    onChange={(value) => model.setOpenLinksIn(value as Place)}
                  />
                }
              />
              <SettingRow
                title="Rules by address"
                control={null}
                description="Where a web link opens when its full address matches a pattern, a JavaScript regex. The first rule that matches wins, and a link no rule matches follows Open web links in; ⌘-click still opens the other place. A link a page opens in a new window follows them too."
                below={
                  <>
                    <Path path="browser.linkRules" />
                    <div className="proto-editor">
                      <Body model={model} />
                    </div>
                  </>
                }
              />
            </ul>
          </section>
        </div>
      </main>
    </div>
  )
}

function Path({ path }: { path: string }) {
  return (
    <div className="iv-settings-page__path">
      <Text size="xs" tone="faint" mono>
        {path}
      </Text>
    </div>
  )
}
