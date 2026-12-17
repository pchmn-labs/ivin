import { useEffect, useState } from "react"

export function App() {
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/hello")
      .then((response) => response.json() as Promise<{ message: string }>)
      .then((body) => setMessage(body.message))
      .catch(() => setMessage("The backend did not answer."))
  }, [])

  return (
    <main className="page">
      <h1>__NAME__</h1>
      <p>{message ?? "Asking the backend…"}</p>
    </main>
  )
}
