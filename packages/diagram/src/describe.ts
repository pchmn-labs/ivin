import type { Diagram } from "@ivin/contracts/diagram"

// The diagram in words, for a screen reader.
export const describeDiagram = ({ cards, links }: Diagram) => {
  const titles = new Map(cards.map(({ id, title }) => [id, title]))
  return {
    cards: cards.map(({ title, text, lines = [], steps = [] }) => {
      const details = [
        ...(text === undefined ? [] : [text]),
        ...lines.map((line) =>
          line.category === undefined ? line.text : `${line.text} (${line.category})`,
        ),
        ...steps.map((step, i) => `${i + 1}. ${step}`),
      ]
      return details.length === 0 ? title : `${title}: ${details.join(", ")}`
    }),
    links: links.map(
      ({ from, to, label }) =>
        `${titles.get(from)} to ${titles.get(to)}${label === undefined ? "" : `: ${label}`}`,
    ),
  }
}
