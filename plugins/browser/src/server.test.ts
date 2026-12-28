import type {
  ApprovalRequest,
  Json,
  MethodCall,
  PluginEvents,
  ServerContext,
  WebPageInfo,
} from "@ivin/plugin-api/server"
import { expect, test, vi } from "vitest"
import { activate } from "./server.ts"

const makeFakeContext = (options?: {
  initialSettings?: Record<string, Json>
  approve?: (sessionId: string, request: ApprovalRequest) => Promise<string | null>
  onSetSetting?: (key: string, value: Json, apply: () => void) => Promise<void>
}) => {
  const settings = new Map<string, Json>(Object.entries(options?.initialSettings ?? {}))
  const listeners: Array<{ name: string; handler: (event: never) => void }> = []
  const send = <E extends keyof PluginEvents>(name: E, event: PluginEvents[E]) => {
    for (const listener of listeners) if (listener.name === name) listener.handler(event as never)
  }
  const methods = new Map<
    string,
    {
      handler: (args: Json, call: MethodCall) => Json | Promise<Json | void> | void
      args?: { readonly [key: string]: Json }
    }
  >()
  const openedViews: Array<{ sessionId: string; view: string; params: Record<string, Json> }> = []
  const approvals: Array<{ sessionId: string; request: ApprovalRequest }> = []
  const pages = new Map<string, WebPageInfo>()

  const webPages: ServerContext["webPages"] = {
    list: vi.fn(async (prefix: string) =>
      [...pages.values()].filter((page) => page.key.startsWith(prefix)),
    ),
    open: vi.fn(async (key: string, url: string) => {
      pages.set(key, { key, url, title: `Title of ${url}`, sleeping: false })
      return { url, title: `Title of ${url}` }
    }),
    navigate: vi.fn(async (key: string, url: string) => {
      pages.set(key, { key, url, title: `Title of ${url}`, sleeping: false })
      return { url, title: `Title of ${url}` }
    }),
    close: vi.fn(async (key: string) => {
      pages.delete(key)
    }),
    snapshot: vi.fn(async (key: string) => {
      const page = pages.get(key)!
      return { url: page.url, title: page.title, snapshot: 'button [e1] "Go"' }
    }),
    readText: vi.fn(async (key: string) => {
      const page = pages.get(key)!
      return { url: page.url, title: page.title, text: "Hello world" }
    }),
    screenshot: vi.fn(async () => ({ data: "iVBORw0KGgo=", mimeType: "image/png" as const })),
    console: vi.fn(async (key: string) => ({
      url: pages.get(key)!.url,
      messages: [{ level: "info", text: "booted", source: "app.js", line: 1 }],
    })),
    click: vi.fn(async (key: string) => {
      const page = pages.get(key)!
      return { url: page.url, title: page.title }
    }),
    type: vi.fn(async (key: string) => {
      const page = pages.get(key)!
      return { url: page.url, title: page.title }
    }),
    press: vi.fn(async (key: string) => {
      const page = pages.get(key)!
      return { url: page.url, title: page.title }
    }),
    evaluate: vi.fn(async (key: string) => ({
      url: pages.get(key)!.url,
      result: 42,
    })),
  }

  const ctx: ServerContext = {
    signal: new AbortController().signal,
    dataDir: "",
    events: {
      on: (name: string, handler: unknown) => {
        listeners.push({ name, handler: handler as (event: never) => void })
        return () => {}
      },
    },
    transcript: {
      getEvent: async () => undefined,
      listEvents: async () => ({ events: [], next: null }),
    },
    sessions: {
      list: async () => [],
      get: async () => undefined,
      send: async () => null as never,
      create: async () => null as never,
    },
    annotations: {
      add: async () => null as never,
      remove: async () => {},
      list: async () => [],
      listAll: async () => [],
    },
    storage: { get: async () => undefined, set: async () => {} },
    methods: {
      register: (name, { args }, handler) => {
        const method = { handler: handler as never, ...(args ? { args } : {}) }
        methods.set(name, method)
        return () => {
          if (methods.get(name) === method) methods.delete(name)
        }
      },
      call: async () => null as never,
    },
    approvals: {
      request: async (sessionId, request) => {
        approvals.push({ sessionId, request })
        return options?.approve ? options.approve(sessionId, request) : "session"
      },
    },
    settings: {
      get: async <T extends Json = Json>(key: string) => settings.get(key) as T | undefined,
      set: async (key: string, value: Json) => {
        const apply = () => {
          settings.set(key, value)
          send("setting.changed", { key, value })
        }
        if (options?.onSetSetting) await options.onSetSetting(key, value, apply)
        else apply()
      },
    },
    views: {
      open: async (sessionId, view, params = {}) => {
        openedViews.push({ sessionId, view, params })
      },
    },
    webPages,
    exec: async () => ({ stdout: "", stderr: "", exitCode: 0 }),
    fetch: async () => new Response(),
    poll: () => () => {},
    setInterval: () => {},
    harness: { beforeSpawn: () => {} },
  }

  const callTool = async (name: string, args: Json, sessionId: string) => {
    const method = methods.get(name)
    if (!method) throw new Error(`Tool ${name} not registered`)
    return method.handler(args, {
      caller: { kind: "agent", sessionId },
      signal: new AbortController().signal,
    })
  }

  const emitSetting = (key: string, value: Json) => {
    settings.set(key, value)
    send("setting.changed", { key, value })
  }

  const deleteSession = (sessionId: string) => {
    send("session.deleted", { sessionId })
  }

  return {
    ctx,
    methods,
    openedViews,
    approvals,
    pages,
    webPages,
    settings,
    callTool,
    emitSetting,
    deleteSession,
  }
}

test("registers all 11 agent tools by default and toggles them with agentTools setting", async () => {
  const fake = makeFakeContext()
  await activate(fake.ctx)
  expect([...fake.methods.keys()].toSorted()).toEqual([
    "click",
    "console",
    "evaluate",
    "list_pages",
    "navigate",
    "new_page",
    "press",
    "read_text",
    "screenshot",
    "snapshot",
    "type",
  ])

  fake.emitSetting("agentTools", false)
  expect(fake.methods.size).toBe(0)

  fake.emitSetting("agentTools", true)
  expect(fake.methods.size).toBe(11)
})

test("starts with no tools when agentTools setting is off", async () => {
  const fake = makeFakeContext({ initialSettings: { agentTools: false } })
  await activate(fake.ctx)
  expect(fake.methods.size).toBe(0)
})

test("allow for this session asks once per session, always allow persists to settings and removing it asks again", async () => {
  const choices = ["session", "always", "deny"]
  const fake = makeFakeContext({
    approve: async () => choices.shift() ?? "deny",
  })
  await activate(fake.ctx)

  // Session 1: first open asks -> "session"
  const opened1 = (await fake.callTool("new_page", { url: "https://example.com" }, "s1")) as {
    pageId: string
  }
  expect(fake.approvals).toHaveLength(1)
  expect(fake.approvals[0]?.request.title).toContain("example.com")
  expect(fake.openedViews).toHaveLength(1)
  expect(fake.openedViews[0]?.view).toBe("browser/page")

  // Session 1: subsequent read does not ask again
  await fake.callTool("read_text", { pageId: opened1.pageId }, "s1")
  expect(fake.approvals).toHaveLength(1)

  // Session 2: asks again -> "always"
  await fake.callTool("new_page", { url: "https://example.com/about" }, "s2")
  expect(fake.approvals).toHaveLength(2)
  expect(fake.settings.get("allowedSites")).toEqual([{ host: "example.com" }])

  // Session 3: always allowed, does not ask
  await fake.callTool("new_page", { url: "https://example.com/docs" }, "s3")
  expect(fake.approvals).toHaveLength(2)

  // Removing from settings makes it ask again -> "deny"
  fake.emitSetting("allowedSites", [])
  await expect(
    fake.callTool("new_page", { url: "https://example.com/secret" }, "s3"),
  ).rejects.toThrow("The user denied access to example.com.")
  expect(fake.approvals).toHaveLength(3)
})

test("denied site leaves page untouched and agents see only their own session's pages", async () => {
  const fake = makeFakeContext({
    approve: async (_sessionId, req) => (req.title.includes("allowed.com") ? "session" : "deny"),
  })
  await activate(fake.ctx)

  const page = (await fake.callTool("new_page", { url: "https://allowed.com" }, "s1")) as {
    pageId: string
  }

  // Denied navigation leaves page untouched
  await expect(
    fake.callTool("navigate", { pageId: page.pageId, url: "https://blocked.com" }, "s1"),
  ).rejects.toThrow("The user denied access to blocked.com.")
  expect(fake.webPages.navigate).not.toHaveBeenCalled()

  // Session 2 cannot list or access session 1's page
  const s2Pages = await fake.callTool("list_pages", {}, "s2")
  expect(s2Pages).toEqual({ pages: [] })
  await expect(fake.callTool("read_text", { pageId: page.pageId }, "s2")).rejects.toThrow(
    "No open page",
  )
})

test("redirect to another host asks approval before loading the new host", async () => {
  const fake = makeFakeContext({
    approve: async (_sessionId, req) => (req.title.includes("a.com") ? "session" : "deny"),
  })
  vi.mocked(fake.webPages.open).mockResolvedValueOnce({
    url: "https://a.com/start",
    title: "A",
    redirectedTo: "https://b.com/target",
  })
  await activate(fake.ctx)

  await expect(fake.callTool("new_page", { url: "https://a.com/start" }, "s1")).rejects.toThrow(
    "The user denied access to b.com.",
  )
  expect(fake.approvals.map((a) => a.request.title)).toEqual([
    "Allow the agent on a.com?",
    "Allow the agent on b.com?",
  ])
  expect(fake.webPages.navigate).not.toHaveBeenCalled()
  expect(fake.webPages.close).toHaveBeenCalledTimes(1)
  expect(fake.openedViews).toHaveLength(0)
})

test("screenshot returns an image AgentToolResult", async () => {
  const fake = makeFakeContext({ approve: async () => "session" })
  await activate(fake.ctx)
  const page = (await fake.callTool("new_page", { url: "https://example.com" }, "s1")) as {
    pageId: string
  }
  const shot = await fake.callTool("screenshot", { pageId: page.pageId }, "s1")
  expect(shot).toEqual({
    content: [{ type: "image", data: "iVBORw0KGgo=", mimeType: "image/png" }],
  })
})

test("concurrent Always allow approvals keep both hosts when setting.changed comes mid-queue", async () => {
  let markFirstEntered!: () => void
  const firstEntered = new Promise<void>((resolve) => {
    markFirstEntered = resolve
  })
  let releaseFirst!: () => void
  let setCalls = 0
  const fake = makeFakeContext({
    approve: async () => "always",
    onSetSetting: async (_key, _value, apply) => {
      setCalls += 1
      if (setCalls === 1) {
        markFirstEntered()
        await new Promise<void>((resolve) => {
          releaseFirst = resolve
        })
      }
      apply()
    },
  })
  await activate(fake.ctx)

  const first = fake.callTool("new_page", { url: "https://a.example" }, "s1")
  await firstEntered
  const second = fake.callTool("new_page", { url: "https://b.example" }, "s1")
  // Wait for B's approval to queue its write behind A before releasing A.
  await vi.waitFor(() => expect(fake.approvals).toHaveLength(2))
  releaseFirst()
  await Promise.all([first, second])

  expect(fake.settings.get("allowedSites")).toEqual([{ host: "a.example" }, { host: "b.example" }])
})

test("a click cancelled while its session is read never reaches the page", async () => {
  const fake = makeFakeContext()
  await activate(fake.ctx)
  await fake.callTool("new_page", { url: "https://a.test/" }, "s1")
  const cancel = new AbortController()
  vi.spyOn(fake.ctx.sessions, "get").mockImplementation(async () => {
    cancel.abort()
    return undefined
  })

  const clicking = fake.methods
    .get("click")!
    .handler({ ref: "e1" }, { caller: { kind: "agent", sessionId: "s1" }, signal: cancel.signal })

  await expect(clicking).rejects.toThrow()
  expect(fake.webPages.click).not.toHaveBeenCalled()
})
