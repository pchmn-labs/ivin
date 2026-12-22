import { useEffect, useRef, useState } from "react"
import { useReadToolCall, type ActionFailure, type ToolCallItem } from "@ivin/plugin-api/ui"
import { toolCallShortened } from "../rules/tool-call-shortened.ts"

type State =
  | { readonly kind: "loading" }
  | { readonly kind: "failed"; readonly failure: ActionFailure }
  | { readonly kind: "ready"; readonly item: ToolCallItem }

export interface FullToolCall {
  readonly item: ToolCallItem | undefined
  readonly loading: boolean
  readonly failure: ActionFailure | null
  readonly retry: () => void
}

export function useFullToolCall(sessionId: string, item: ToolCallItem): FullToolCall {
  const read = useReadToolCall()
  const readRef = useRef(read)
  readRef.current = read
  const shortened = toolCallShortened(item)
  const [state, setState] = useState<State>({ kind: "loading" })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!shortened) return
    let live = true
    setState({ kind: "loading" })
    void readRef.current(sessionId, item.id).then((result) => {
      if (!live) return
      setState(
        "failure" in result
          ? { kind: "failed", failure: result.failure }
          : { kind: "ready", item: result.item },
      )
    })
    return () => {
      live = false
    }
  }, [sessionId, item, shortened, attempt])
  const retry = () => setAttempt((n) => n + 1)
  if (!shortened) return { item, loading: false, failure: null, retry }
  if (state.kind === "ready") return { item: state.item, loading: false, failure: null, retry }
  if (state.kind === "failed")
    return { item: undefined, loading: false, failure: state.failure, retry }
  return { item: undefined, loading: true, failure: null, retry }
}
