import { useEffect, useState } from "react"

interface Theme {
  tokens: Record<string, string>
  surface: string
  colorScheme: "light" | "dark"
}

const applyTheme = (theme: Theme) => {
  const root = document.documentElement
  for (const [name, value] of Object.entries(theme.tokens)) root.style.setProperty(name, value)
  root.dataset["surface"] = theme.surface
  root.dataset["theme"] = theme.colorScheme
  root.style.colorScheme = theme.colorScheme
}

export function App() {
  const [message, setMessage] = useState<string | null>(null)
  const [text, setText] = useState("Please review the latest changes.")
  const [sent, setSent] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/hello")
      .then((response) => response.json() as Promise<{ message: string }>)
      .then((body) => setMessage(body.message))
      .catch(() => setMessage("The backend did not answer."))
  }, [])

  useEffect(() => {
    const events = new EventSource("/api/theme")
    events.onmessage = (event) => applyTheme(JSON.parse(event.data) as Theme)
    return () => events.close()
  }, [])

  const send = async () => {
    setSent(null)
    try {
      const response = await fetch("/api/send-to-agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      })
      const body = (await response.json()) as { sessionId?: string; error?: string }
      setSent(response.ok ? "In the composer of the session." : (body.error ?? "Failed."))
    } catch {
      setSent("The backend did not answer.")
    }
  }

  return (
    <main className="page">
      <h1>__NAME__</h1>
      <p>{message ?? "Asking the backend…"}</p>
      <section className="send">
        <textarea
          aria-label="Text to put in the composer"
          value={text}
          rows={3}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="button" onClick={() => void send()}>
          Send to the agent
        </button>
        {sent && <p role="status">{sent}</p>}
      </section>
    </main>
  )
}
