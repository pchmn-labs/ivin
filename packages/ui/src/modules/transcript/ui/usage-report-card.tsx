import { useNow, usageTone } from "@ivin/plugin-api/ui"
import type { UsageGroup, UsageMeter, UsageReportCardProps, UsageTable } from "@ivin/plugin-api/ui"
import { Disclosure } from "../../../core/components/disclosure/disclosure.tsx"
import { MeterCard } from "../../../core/components/meter-card/meter-card.tsx"
import { Stack } from "../../../core/components/stack/stack.tsx"
import { SessionMarkdown } from "../../file/ui/session-markdown.tsx"
import { timeUntilReset } from "../rules/reset-time.ts"

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// Agent text goes into Markdown as plain text, never as syntax.
const plain = (text: string) => text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&")

const tableMarkdown = (table: UsageTable) =>
  [
    `| ${plain(table.title)} | % of usage |`,
    "| --- | ---: |",
    ...table.rows.map((row) => `| ${plain(row.name)} | ${row.share}% |`),
  ].join("\n")

const groupMarkdown = (group: UsageGroup) =>
  [
    plain(group.title),
    group.tips.map((tip) => `- **${tip.share}%** ${plain(tip.text)}`).join("\n"),
    ...group.tables.map(tableMarkdown),
    group.other.map(plain).join("\n\n"),
  ]
    .filter((part) => part !== "")
    .join("\n\n")

const resetDetail = (meter: UsageMeter, now: number) => {
  if (meter.reset === undefined) return undefined
  const left = timeUntilReset(meter, now)
  return left === undefined ? capitalize(meter.reset) : `${capitalize(meter.reset)} (${left})`
}

export function UsageReportCard({ report, sessionId, ...rest }: UsageReportCardProps) {
  const now = useNow(30_000)
  return (
    <Stack gap={2} {...rest}>
      {report.rows.map((row, index) => (
        <MeterCard
          key={index}
          meters={row.map((meter) => {
            const detail = resetDetail(meter, now)
            const tone = usageTone(meter.percent)
            return {
              label: meter.label,
              value: meter.percent,
              valueLabel: `${meter.percent}%`,
              ...(detail !== undefined && { detail }),
              ...(tone !== undefined && { tone }),
            }
          })}
        >
          {index === report.rows.length - 1 && report.groups.length > 0 && (
            <Disclosure summary="What's contributing to your usage?">
              <SessionMarkdown
                text={report.groups.map(groupMarkdown).join("\n\n")}
                sessionId={sessionId}
              />
            </Disclosure>
          )}
        </MeterCard>
      ))}
    </Stack>
  )
}
