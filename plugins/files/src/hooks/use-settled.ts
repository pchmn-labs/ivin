import { useEffect, useState } from "react"

// `value` once it has stayed the same for `delay` ms, so a search waits for a pause in typing.
export function useSettled<A>(value: A, key: string, delay: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [key])
  return settled
}
