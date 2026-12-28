import { Effect, Exit, Layer } from "effect"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { expect, test } from "vitest"
import { layerDatabase } from "./database.ts"
import { DatabaseSchemaTooNew, migrations, runMigrations, type Migration } from "./migrations.ts"

const first: Migration = { version: 1, sql: "CREATE TABLE a (id INTEGER)" }
const second: Migration = { version: 2, sql: "CREATE TABLE b (id INTEGER)" }
const tables = (db: DatabaseSync) =>
  (
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as {
      name: string
    }[]
  )
    .map((row) => row.name)
    .filter((name) => name !== "migrations")
const versions = (db: DatabaseSync) =>
  (
    db.prepare("SELECT version FROM migrations ORDER BY version").all() as { version: number }[]
  ).map((row) => row.version)

test("an empty database is brought to the latest version", () => {
  const db = new DatabaseSync(":memory:")

  Effect.runSync(runMigrations(db, migrations))

  expect(versions(db)).toEqual(migrations.map((m) => m.version))
  expect(tables(db)).toContain("projects")
})

test("a database at an older version only gets the missing migrations", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, [first]))

  Effect.runSync(runMigrations(db, [first, second]))

  expect(versions(db)).toEqual([1, 2])
  expect(tables(db)).toEqual(["a", "b"])
})

test("a failing migration leaves the database untouched", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, [first]))

  const exit = Effect.runSyncExit(
    runMigrations(db, [first, second, { version: 3, sql: "NOT SQL" }]),
  )

  expect(Exit.isFailure(exit)).toBe(true)
  expect(versions(db)).toEqual([1])
  expect(tables(db)).toEqual(["a"])
})

test("a newer database makes the server refuse to start and says why", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ivin-db-"))
  try {
    const path = join(dir, "ivin.db")
    await Effect.runPromise(Effect.scoped(Layer.build(layerDatabase(path, [first, second]))))

    const exit = await Effect.runPromiseExit(
      Effect.scoped(Layer.build(layerDatabase(path, [first]))),
    )

    const error = Exit.isFailure(exit)
      ? exit.cause.reasons.map((r) => (r as { error?: unknown }).error)[0]
      : null
    expect(error).toBeInstanceOf(DatabaseSchemaTooNew)
    expect((error as DatabaseSchemaTooNew).message).toContain("version 2")
    expect((error as DatabaseSchemaTooNew).message).toContain("version 1")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the milestone 1 project becomes the one open, selected project with a tab per session", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 5)))
  const project = db.prepare("INSERT INTO projects (path, name, last_opened_at) VALUES (?, ?, ?)")
  project.run("/a/old", "old", 1)
  project.run("/a/current", "current", 2)
  const session = db.prepare(
    `INSERT INTO sessions (id, project_path, title, created_at, last_activity_at)
     VALUES (?, ?, 't', 0, ?)`,
  )
  session.run("s-old", "/a/current", 10)
  session.run("s-recent", "/a/current", 30)
  session.run("s-mid", "/a/current", 20)
  session.run("s-other", "/a/old", 40)

  Effect.runSync(runMigrations(db))

  expect(db.prepare("SELECT path, position, selected_session_id FROM open_projects").all()).toEqual(
    [{ path: "/a/current", position: 0, selected_session_id: "s-recent" }],
  )
  expect(db.prepare("SELECT selected_project_path FROM workspace").all()).toEqual([
    { selected_project_path: "/a/current" },
  ])
  expect(db.prepare("SELECT session_id, project_path FROM tabs ORDER BY position").all()).toEqual([
    { session_id: "s-recent", project_path: "/a/current" },
    { session_id: "s-mid", project_path: "/a/current" },
    { session_id: "s-old", project_path: "/a/current" },
  ])
})

test("a database with no project gets no open project", () => {
  const db = new DatabaseSync(":memory:")

  Effect.runSync(runMigrations(db))

  expect(db.prepare("SELECT * FROM open_projects").all()).toEqual([])
  expect(db.prepare("SELECT * FROM tabs").all()).toEqual([])
})

test("an existing session gets its project folder as its working folder, with no branch", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 6)))
  db.prepare(
    `INSERT INTO sessions (id, project_path, title, created_at, last_activity_at)
     VALUES ('s', '/a/project', 't', 0, 0)`,
  ).run()

  Effect.runSync(runMigrations(db))

  expect(db.prepare("SELECT working_folder, branch FROM sessions").all()).toEqual([
    { working_folder: "/a/project", branch: null },
  ])
})

test("a session already stored counts its status as changed at its last activity", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 7)))
  db.prepare(
    `INSERT INTO sessions (id, project_path, title, created_at, last_activity_at)
     VALUES ('s1', '/p', 't', 0, 42)`,
  ).run()

  Effect.runSync(runMigrations(db))

  expect(db.prepare("SELECT status_changed_at FROM sessions").all()).toEqual([
    { status_changed_at: 42 },
  ])
})

test("a stored session gets claude's default effort and permission mode, confirmed once it started", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 10)))
  db.exec(
    `INSERT INTO sessions (id, project_path, title, model, created_at, last_activity_at)
     VALUES ('started', '/p', 't', 'opus', 7, 9), ('fresh', '/p', 't', 'opus', 8, 8);
     INSERT INTO transcript_events (id, session_id, sequence, type, at, payload)
     VALUES ('e', 'started', 1, 'user_message', 9, '{}')`,
  )

  Effect.runSync(runMigrations(db))

  expect(
    db
      .prepare(
        `SELECT id, effort, permission_mode, confirmed_run_options, relaunch_failure
         FROM sessions ORDER BY id`,
      )
      .all(),
  ).toEqual([
    {
      id: "fresh",
      effort: "high",
      permission_mode: "manual",
      confirmed_run_options: null,
      relaunch_failure: null,
    },
    {
      id: "started",
      effort: "high",
      permission_mode: "manual",
      confirmed_run_options: '{"model":"opus","effort":"high","permissionMode":"manual"}',
      relaunch_failure: null,
    },
  ])
})

test("a stored title counts as the first message's when that message holds it, else as the user's", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 17)))
  const long = `${"word ".repeat(20)}end`
  db.exec(
    `INSERT INTO sessions (id, project_path, title, title_locked, created_at, last_activity_at)
     VALUES ('fresh', '/p', 'New session', 0, 0, 0), ('message', '/p', 'Fix the bug', 1, 0, 0),
       ('cut', '/p', '${long.slice(0, 59).trimEnd()}…', 1, 0, 0), ('named', '/p', 'Mine', 1, 0, 0);
     INSERT INTO transcript_events (id, session_id, sequence, type, at, payload) VALUES
       ('e1', 'message', 1, 'user_message', 0, '{"text":"Fix the bug\\nplease"}'),
       ('e2', 'cut', 1, 'user_message', 0, '{"text":"${long}"}'),
       ('e3', 'named', 1, 'user_message', 0, '{"text":"Fix the bug"}'),
       ('e4', 'named', 2, 'user_message', 0, '{"text":"Mine"}')`,
  )

  Effect.runSync(runMigrations(db))

  expect(db.prepare("SELECT id, title_source FROM sessions ORDER BY id").all()).toEqual([
    { id: "cut", title_source: "message" },
    { id: "fresh", title_source: null },
    { id: "message", title_source: "message" },
    { id: "named", title_source: "user" },
  ])
})

test("stored events lose their raw line and keep the rest of their payload", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 21)))
  db.exec(
    `INSERT INTO sessions (id, project_path, title, created_at, last_activity_at)
     VALUES ('s', '/p', 't', 0, 0);
     INSERT INTO transcript_events (id, session_id, sequence, type, at, payload) VALUES
       ('e1', 's', 1, 'assistant_text', 0, '{"type":"assistant_text","text":"hi","raw":{"line":"x"}}'),
       ('e2', 's', 2, 'interruption', 0, '{"type":"interruption","raw":null}')`,
  )

  Effect.runSync(runMigrations(db))

  expect(db.prepare("SELECT payload FROM transcript_events ORDER BY sequence").all()).toEqual([
    { payload: '{"type":"assistant_text","text":"hi"}' },
    { payload: '{"type":"interruption"}' },
  ])
})

test("a stored background task gets its item's id, tool call and start", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 23)))
  db.exec(
    `INSERT INTO sessions (id, project_path, title, created_at, last_activity_at, background_tasks)
     VALUES ('s', '/p', 't', 0, 0, '[{"taskId":"k1","kind":"command","description":"Build"}]'),
            ('idle', '/p', 't', 0, 0, '[]');
     INSERT INTO transcript_items (id, session_id, position, type, payload) VALUES
       ('i1', 's', 3, 'task', '{"id":"i1","type":"task","taskId":"k1","toolCallId":"t1","kind":"command","description":"Build","at":42}')`,
  )

  Effect.runSync(runMigrations(db))

  const tasks = db.prepare("SELECT id, background_tasks FROM sessions ORDER BY id").all() as {
    id: string
    background_tasks: string
  }[]
  expect(tasks.map((row) => [row.id, JSON.parse(row.background_tasks)])).toEqual([
    ["idle", []],
    [
      "s",
      [
        {
          taskId: "k1",
          kind: "command",
          description: "Build",
          itemId: "i1",
          toolCallId: "t1",
          at: 42,
        },
      ],
    ],
  ])
})

test("stored file, diff and committed diff sub-views become views with parameters", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 24)))
  db.exec(
    `INSERT INTO sub_views (session_id, position, kind, path, working_folder, selected) VALUES
       ('s', 0, 'file', 'a.txt', '/w', 0),
       ('s', 1, 'diff', 'a.txt', '/w', 1),
       ('s', 2, 'committed_diff', 'b.txt', '/w', 0)`,
  )

  Effect.runSync(runMigrations(db))

  expect(
    db
      .prepare(
        "SELECT position, view, params, working_folder, selected FROM sub_views ORDER BY position",
      )
      .all(),
  ).toEqual([
    {
      position: 0,
      view: "files/file",
      params: '{"path":"a.txt"}',
      working_folder: "/w",
      selected: 0,
    },
    {
      position: 1,
      view: "changes/diff",
      params: '{"kind":"working","path":"a.txt"}',
      working_folder: "/w",
      selected: 1,
    },
    {
      position: 2,
      view: "changes/diff",
      params: '{"kind":"committed","path":"b.txt"}',
      working_folder: "/w",
      selected: 0,
    },
  ])
})

test("a stored tab keeps its session, project, position and layout, and holds no page view", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 32)))
  db.exec(
    `INSERT INTO tabs (session_id, project_path, position, full_width, session_tab_selected)
       VALUES ('s', '/p', 3, 1, 1)`,
  )

  Effect.runSync(runMigrations(db))

  expect(db.prepare("SELECT * FROM tabs").all()).toEqual([
    {
      project_path: "/p",
      position: 3,
      session_id: "s",
      view: null,
      params: null,
      full_width: 1,
      session_tab_selected: 1,
      side_column_hidden: 0,
      group_id: null,
    },
  ])
})

test("a stored image takes the time of the message that sent it, else its session's creation", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 25)))
  db.exec(
    `INSERT INTO sessions (id, project_path, working_folder, title, created_at, last_activity_at)
     VALUES ('s', '/p', '/p', 't', 3, 3);
     INSERT INTO transcript_events (id, session_id, sequence, type, at, payload)
     VALUES ('m1', 's', 1, 'user_message', 50,
       '{"type":"user_message","text":"","images":[{"id":"i1","number":1,"mediaType":"image/png"}]}');
     INSERT INTO images (id, session_id, number, media_type)
     VALUES ('i1', 's', 1, 'image/png'), ('lost', 's', 2, 'image/png')`,
  )

  Effect.runSync(runMigrations(db))

  expect(db.prepare("SELECT id, sent_at, deleted_at FROM images ORDER BY id").all()).toEqual([
    { id: "i1", sent_at: 50, deleted_at: null },
    { id: "lost", sent_at: 3, deleted_at: null },
  ])
})

test("stored transcript items get the columns the open-items and task queries filter on", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations.slice(0, 31)))
  db.exec(
    `INSERT INTO transcript_items (id, session_id, position, type, payload) VALUES
       ('a', 's', 1, 'tool_call', '{"status":"running"}'),
       ('b', 's', 2, 'tool_call', '{"status":"done","parentToolCallId":"t"}'),
       ('c', 's', 3, 'approval', '{"decision":null}')`,
  )

  Effect.runSync(runMigrations(db))

  expect(
    db
      .prepare("SELECT id, parent_tool_call_id, status, decision FROM transcript_items ORDER BY id")
      .all()
      .map((row) => ({ ...row })),
  ).toEqual([
    { id: "a", parent_tool_call_id: null, status: "running", decision: null },
    { id: "b", parent_tool_call_id: "t", status: "done", decision: null },
    { id: "c", parent_tool_call_id: null, status: null, decision: null },
  ])
})

test("a session's usage and context events are read through an index", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations))
  const plan = (sql: string) =>
    (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[])
      .map((row) => row.detail)
      .join("\n")

  expect(
    plan("SELECT COUNT(*) FROM transcript_events WHERE session_id = ? AND type = 'usage'"),
  ).toContain("USING COVERING INDEX events_by_session_and_type")
  expect(
    plan(
      "SELECT payload FROM transcript_events WHERE session_id = ? AND type = 'context' ORDER BY sequence DESC LIMIT 1",
    ),
  ).toContain("USING INDEX events_by_session_and_type")
})

test("a project's plugin changes and a session's user messages are read through an index", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations))
  const plan = (sql: string) =>
    (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[])
      .map((row) => row.detail)
      .join("\n")

  expect(plan("SELECT plugin FROM project_plugin_changes WHERE project = ? ORDER BY id")).toContain(
    "USING INDEX project_plugin_changes_by_project",
  )
  expect(
    plan("SELECT payload FROM transcript_events WHERE session_id = ? AND type = 'user_message'"),
  ).toContain("USING INDEX events_by_session_and_type")
})

test("a page of a session's events of one type is read through an index", () => {
  const db = new DatabaseSync(":memory:")
  Effect.runSync(runMigrations(db, migrations))
  const plan = db
    .prepare(
      "EXPLAIN QUERY PLAN SELECT payload FROM transcript_events WHERE session_id = ? AND type = ? AND sequence > ? ORDER BY sequence",
    )
    .all() as { detail: string }[]

  expect(plan.map((row) => row.detail)).toEqual([
    "SEARCH transcript_events USING INDEX events_by_session_and_type (session_id=? AND type=? AND sequence>?)",
  ])
})
