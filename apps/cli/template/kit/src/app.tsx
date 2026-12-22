import { Button, ErrorMessage, IconButton, Menu, Select, TextArea } from "@ivin/kit"
import { useEffect, useState } from "react"

interface Theme {
  tokens: Record<string, string>
  surface: string
  colorScheme: "light" | "dark"
}

// The tokens come computed from ivin's window, so the page matches its theme, Flat or Relief.
const applyTheme = (theme: Theme) => {
  const root = document.documentElement
  for (const [name, value] of Object.entries(theme.tokens)) root.style.setProperty(name, value)
  root.dataset["surface"] = theme.surface
  root.dataset["theme"] = theme.colorScheme
  root.style.colorScheme = theme.colorScheme
}

const requests = [
  { value: "review", label: "Review", text: "Please review the latest changes." },
  { value: "explain", label: "Explain", text: "Please explain how this part of the code works." },
  { value: "test", label: "Test", text: "Please add tests for the latest changes." },
]

export function App() {
  const [message, setMessage] = useState<string | null>(null)
  const [request, setRequest] = useState("review")
  const [text, setText] = useState(requests[0].text)
  const [sent, setSent] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)

  const askBackend = () => {
    fetch("/api/hello")
      .then((response) => response.json() as Promise<{ message: string }>)
      .then((body) => setMessage(body.message))
      .catch(() => setMessage("The backend did not answer."))
  }

  useEffect(askBackend, [])

  useEffect(() => {
    const events = new EventSource("/api/theme")
    events.onmessage = (event) => applyTheme(JSON.parse(event.data) as Theme)
    return () => events.close()
  }, [])

  const pick = (value: string) => {
    setRequest(value)
    setText(requests.find((option) => option.value === value)?.text ?? "")
  }

  const send = async () => {
    setSent(null)
    setFailed(null)
    try {
      const response = await fetch("/api/send-to-agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      })
      const body = (await response.json()) as { sessionId?: string; error?: string }
      if (response.ok) setSent("In the composer of the session.")
      else setFailed(body.error ?? "Failed.")
    } catch {
      setFailed("The backend did not answer.")
    }
  }

  return (
    <main className="page">
      <header className="page__head">
        <h1>__NAME__</h1>
        <Menu
          align="end"
          trigger={<IconButton icon="ellipsis" label="More" />}
          items={[
            { label: "Ask the backend again", onSelect: askBackend },
            { label: "Clear the text", onSelect: () => setText("") },
          ]}
        />
      </header>
      <p className="page__muted">{message ?? "Asking the backend…"}</p>
      <section className="send">
        <Select label="Request" value={request} onChange={pick} options={requests} />
        <TextArea
          label="Text to put in the composer"
          value={text}
          rows={3}
          onChange={(event) => setText(event.target.value)}
        />
        <Button variant="primary" onClick={() => void send()}>
          Send to the agent
        </Button>
        {sent && <p role="status">{sent}</p>}
        {failed && <ErrorMessage message={failed} onRetry={() => void send()} />}
      </section>
    </main>
  )
}
