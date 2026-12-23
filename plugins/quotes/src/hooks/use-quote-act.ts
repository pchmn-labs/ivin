import { useEffect } from "react"
import { useQuoteInDraft, type MessageQuote } from "@ivin/plugin-api/ui"

type QuoteAct = (sessionId: string, quote: MessageQuote) => void

// A transcript action runs outside React, so it reaches the host's act through the window's overlay, mounted while a project is open.
let current: QuoteAct | null = null

export const currentQuoteAct = (): QuoteAct => {
  if (current === null) throw new Error("The quotes plugin's overlay is not mounted.")
  return current
}

export const useProvideQuoteAct = () => {
  const quote = useQuoteInDraft()
  useEffect(() => {
    current = quote
  }, [quote])
}
