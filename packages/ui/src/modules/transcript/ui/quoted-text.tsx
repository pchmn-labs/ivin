import type { QuotedText } from "@ivin/contracts/quoted-text"
import { Icon } from "@ivin/kit"
import { quoteExcerpt } from "../rules/quoted-text.ts"
import "./pasted-text.css"
import "./quoted-text.css"

export function QuoteMarker({ quote, onOpen }: { quote: QuotedText; onOpen: () => void }) {
  const excerpt = quoteExcerpt(quote)
  return (
    <button
      type="button"
      className="iv-quote-marker"
      aria-label={`Go to the quoted text: ${excerpt}`}
      title={quote.text}
      onClick={onOpen}
    >
      <Icon name="quote" size={12} />
      <span className="iv-quote-marker__text">{excerpt}</span>
    </button>
  )
}
