import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react"
import arrowUp from "@phosphor-icons/core/assets/bold/arrow-up-bold.svg?raw"
import caretDown from "@phosphor-icons/core/assets/regular/caret-down.svg?raw"
import stop from "@phosphor-icons/core/assets/fill/stop-fill.svg?raw"

const PLACEHOLDER = "Ask the agent, paste an image, /skills, @files"

interface Suggestion {
  readonly text: string
  readonly accept: () => void
}

export interface Variant {
  readonly name: string
  // Drawn in the empty field in place of the placeholder.
  readonly inField?: (suggestion: Suggestion) => ReactNode
  // Drawn above the field, inside the composer; the placeholder stays.
  readonly aboveField?: (suggestion: Suggestion) => ReactNode
}

function Icon({ svg, size = 14 }: { svg: string; size?: number }) {
  return (
    <span
      className="proto-icon"
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

function Key({ children }: { children: ReactNode }) {
  return <kbd className="proto-key">{children}</kbd>
}

const words = (text: string) =>
  text.split(" ").map((word, index) => (
    <span key={index} className="proto-typed__word" style={{ animationDelay: `${index * 35}ms` }}>
      {word}{" "}
    </span>
  ))

export const VARIANTS: ReadonlyArray<Variant> = [
  {
    name: "Settle",
    inField: ({ text }) => (
      <span className="proto-ghost-suggestion proto-settle">
        {text}
        <Key>Tab</Key>
      </span>
    ),
  },
  {
    name: "Typed",
    inField: ({ text }) => (
      <span
        className="proto-ghost-suggestion proto-typed"
        style={{ ["--proto-words" as string]: text.split(" ").length }}
      >
        {words(text)}
        <Key>Tab</Key>
      </span>
    ),
  },
  {
    name: "Roll",
    inField: ({ text }) => (
      <span className="proto-roll">
        <span className="proto-roll__out">{PLACEHOLDER}</span>
        <span className="proto-ghost-suggestion proto-roll__in">
          {text}
          <Key>Tab</Key>
        </span>
      </span>
    ),
  },
  {
    name: "Glint",
    inField: ({ text }) => (
      <span className="proto-ghost-suggestion proto-glint">
        <span className="proto-glint__text">{text}</span>
        <Key>Tab</Key>
      </span>
    ),
  },
]

interface Turn {
  readonly user: string
  readonly agent: ReactNode
  readonly next: string
}

const TURNS: ReadonlyArray<Turn> = [
  {
    user: "Add a /health endpoint to the server that returns the uptime.",
    agent: (
      <>
        Added <code>GET /health</code> in <code>server/routes.ts</code>. It returns{" "}
        <code>{'{ status: "ok", uptime }'}</code>, the uptime in seconds from{" "}
        <code>process.uptime()</code>. I did not add a test for it.
      </>
    ),
    next: "Add a test for the /health endpoint",
  },
  {
    user: "Add a test for the /health endpoint",
    agent: (
      <>
        Added <code>server/routes.test.ts</code>: it checks the status code and that{" "}
        <code>uptime</code> is a positive number. All 14 tests pass.
      </>
    ),
    next: "Commit these changes",
  },
  {
    user: "Commit these changes",
    agent: (
      <>
        Committed <code>feat(server): add a /health endpoint</code> on <code>feat/health</code>.
      </>
    ),
    next: "Push the branch and open a pull request",
  },
]

interface Message {
  readonly role: "user" | "agent"
  readonly body: ReactNode
}

export function Stage({ variant }: { variant: Variant }) {
  const field = useRef<HTMLDivElement>(null)
  const [messages, setMessages] = useState<ReadonlyArray<Message>>([
    { role: "user", body: TURNS[0]!.user },
  ])
  const [turn, setTurn] = useState(0)
  const [working, setWorking] = useState(true)
  const [suggestion, setSuggestion] = useState<string | null>(null)
  const [text, setText] = useState("")

  const finishTurn = (index: number) => {
    const done = TURNS[index] ?? TURNS.at(-1)!
    setMessages((current) => [...current, { role: "agent", body: done.agent }])
    setWorking(false)
    // Claude Code writes the suggestion a moment after the answer.
    window.setTimeout(() => setSuggestion(done.next), 700)
  }

  useEffect(() => {
    field.current?.focus()
    const timer = window.setTimeout(() => finishTurn(0), 900)
    return () => window.clearTimeout(timer)
  }, [])

  const setField = (value: string) => {
    const element = field.current
    if (!element) return
    element.textContent = value
    setText(value)
    element.focus()
    const range = document.createRange()
    range.selectNodeContents(element)
    range.collapse(false)
    getSelection()?.removeAllRanges()
    getSelection()?.addRange(range)
  }

  const shown = suggestion !== null && text === "" ? suggestion : null
  const accept = () => {
    if (shown === null) return
    setField(shown)
    const element = field.current
    if (!element) return
    element.removeAttribute("data-accepted")
    // Reading the layout restarts the animation on the next attribute.
    void element.offsetWidth
    element.setAttribute("data-accepted", "")
  }

  const send = () => {
    const message = text.trim()
    if (message === "" || working) return
    const next = turn + 1
    setMessages((current) => [...current, { role: "user", body: message }])
    setField("")
    setSuggestion(null)
    setWorking(true)
    setTurn(next)
    window.setTimeout(() => finishTurn(next), 1400)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const plain = !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey
    if (shown !== null && plain && (event.key === "Tab" || event.key === "ArrowRight")) {
      event.preventDefault()
      accept()
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      send()
    }
  }

  const props = shown === null ? null : { text: shown, accept }

  return (
    <div className="proto-stage">
      <div className="proto-transcript">
        <div className="proto-column">
          {messages.map((message, index) =>
            message.role === "user" ? (
              <div key={index} className="proto-bubble">
                {message.body}
              </div>
            ) : (
              <p key={index} className="proto-answer">
                {message.body}
              </p>
            ),
          )}
          {working && <p className="proto-working">Working…</p>}
        </div>
      </div>
      <div className="proto-dock">
        <div className="proto-column">
          <div className="proto-composer" data-working={working || undefined}>
            {props && variant.aboveField && (
              <div key={props.text} className="proto-above">
                {variant.aboveField(props)}
              </div>
            )}
            <div className="proto-editor">
              {text === "" && (
                <span className="proto-placeholder" aria-hidden="true">
                  {props && variant.inField ? (
                    <span key={props.text} className="proto-enter">
                      {variant.inField(props)}
                    </span>
                  ) : (
                    PLACEHOLDER
                  )}
                </span>
              )}
              <div
                ref={field}
                className="proto-field"
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-label="Message"
                aria-placeholder={shown ?? PLACEHOLDER}
                onInput={(event) => setText(event.currentTarget.textContent ?? "")}
                onKeyDown={onKeyDown}
              />
            </div>
            <div className="proto-footer">
              <button type="button" className="proto-runoptions" tabIndex={-1}>
                <span className="proto-harness" aria-hidden="true">
                  ✳
                </span>
                Sonnet 5.5 · High · Manual
                <Icon svg={caretDown} size={12} />
              </button>
              {working && text === "" ? (
                <button type="button" className="proto-send proto-send--stop" aria-label="Stop">
                  <Icon svg={stop} size={12} />
                </button>
              ) : (
                <button
                  type="button"
                  className="proto-send"
                  aria-label="Send"
                  disabled={text.trim() === ""}
                  onClick={send}
                >
                  <Icon svg={arrowUp} size={14} />
                </button>
              )}
            </div>
          </div>
          <div className="proto-status">84k tokens (42%) • $1.23</div>
        </div>
      </div>
    </div>
  )
}
