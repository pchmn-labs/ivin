import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react"
import type { CommittedBaseProps } from "@ivin/plugin-api/ui"
import { AsyncResult } from "effect/reactivity"
import { useState } from "react"
import { IconButton } from "../../../core/components/button/button.tsx"
import {
  ComposerMenu,
  ComposerMenuNote,
  type ComposerMenuItem,
} from "../../../core/components/composer-menu/composer-menu.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { KeyHints } from "../../../core/components/key-hints/key-hints.tsx"
import { committedBasesOf } from "../atoms/committed-base.ts"
import { baseBranchesOf } from "../atoms/list-base-branches.ts"
import {
  automaticLabel,
  isLocalBase,
  listedOf,
  localBase,
  missingTarget,
  pullRequestNumber,
  replacedMessage,
  shownBase,
} from "../rules/committed-base.ts"
import "./committed-base.css"

const NO_BRANCHES = { origin: [], local: [] }

export function CommittedBase({ session, listing, repository }: CommittedBaseProps) {
  const key = repository?.name ?? ""
  const [bases, setBases] = useAtom(committedBasesOf(session.id))
  const picked = bases[key] ?? null
  const setPicked = (value: string | null) => {
    const { [key]: _dropped, ...others } = bases
    setBases(value === null ? others : { ...others, [key]: value })
  }
  const head = repository === undefined ? session.branch : repository.branch
  const [open, setOpen] = useState(false)
  const branchesAtom = baseBranchesOf(session.id, key)
  const branchList = useAtomValue(branchesAtom)
  const refresh = useAtomRefresh(branchesAtom)
  const branches = AsyncResult.getOrElse(branchList, () => NO_BRANCHES)

  const listed = listedOf(listing)
  const automatic = listed?.automatic ?? { base: null }
  const automaticName = automaticLabel(automatic.pullRequest)
  const number = pullRequestNumber(automatic.pullRequest)
  const comparedWith = listed?.base ?? picked
  const base = comparedWith === null ? null : shownBase(comparedWith)
  const warning = listed === null ? null : replacedMessage(listed, picked)
  const missing = listed === null ? null : missingTarget(listed, picked)
  const fromPullRequest = picked === null && number !== null && missing === null
  const branch = (value: string, label: string): ComposerMenuItem<string | null> => ({
    value,
    key: value,
    label,
    icon: "git-branch",
    mono: true,
    checked: value === picked,
    testId: "base-row",
  })

  return (
    <div className="iv-committed-base">
      <div className="iv-committed-base__field">
        <div className="iv-committed-base__line">
          <span className="iv-committed-base__name" data-head title={head ?? undefined}>
            {head ?? "HEAD"}
          </span>
          {fromPullRequest && (
            <span className="iv-committed-base__why">
              <Icon name="git-pull-request" size={12} />#{number}
            </span>
          )}
        </div>
        <ComposerMenu<string | null>
          label="Compare with"
          side="bottom"
          searchPlaceholder="Find a branch…"
          noMatch={(query) => `No branch matches “${query}”.`}
          groups={[
            {
              items: [
                {
                  value: null,
                  key: "automatic",
                  label: automaticName,
                  ...(missing !== null
                    ? { hint: `${shownBase(missing)} · not in this clone` }
                    : automatic.base !== null && { hint: shownBase(automatic.base) }),
                  checked: picked === null,
                  testId: "base-row",
                },
              ],
            },
            {
              label: "origin",
              items: branches.origin.map((name) => branch(`origin/${name}`, name)),
            },
            {
              label: "Local",
              items: branches.local.map((name) => branch(localBase(name), name)),
            },
          ].filter((group) => group.items.length > 0)}
          open={open}
          onOpenChange={(next) => {
            setOpen(next)
            if (next) refresh()
          }}
          onPick={setPicked}
          checkedLabel="Compared with"
          status={() =>
            AsyncResult.isFailure(branchList) && (
              <ComposerMenuNote>Could not list this repository's branches.</ComposerMenuNote>
            )
          }
          trigger={
            <button
              type="button"
              className="iv-committed-base__line iv-committed-base__pick"
              data-testid="committed-base"
              aria-label={
                base === null
                  ? "No base branch. Pick one"
                  : `Compared with ${base}. Change the base branch`
              }
            >
              {base === null ? (
                <span className="iv-committed-base__why">Pick a branch</span>
              ) : (
                <span className="iv-committed-base__name">{base}</span>
              )}
              {listed !== null && picked === null && !fromPullRequest && (
                <span className="iv-committed-base__why">default</span>
              )}
              {comparedWith !== null && isLocalBase(comparedWith) && (
                <span className="iv-committed-base__why">local</span>
              )}
              <span className="iv-committed-base__grow" data-reset={picked !== null || undefined} />
              <Icon name="chevron-down" size={12} />
            </button>
          }
        >
          <div className="iv-committed-base__foot">
            <KeyHints
              hints={[
                { key: "↑↓", label: "Move" },
                { key: "↵", label: "Pick" },
                { key: "Esc", label: "Close" },
              ]}
            />
          </div>
        </ComposerMenu>
        <span className="iv-committed-base__arrow" aria-hidden>
          <Icon name="arrow-down" size={12} />
        </span>
        {picked !== null && (
          <span className="iv-committed-base__reset">
            <IconButton
              icon="restore"
              label={`Back to ${automaticName}`}
              size="sm"
              onClick={() => setPicked(null)}
            />
          </span>
        )}
      </div>
      {warning !== null && (
        <p className="iv-committed-base__warning" role="status">
          <Icon name="triangle-alert" size={12} />
          <span>{warning}</span>
        </p>
      )}
    </div>
  )
}
