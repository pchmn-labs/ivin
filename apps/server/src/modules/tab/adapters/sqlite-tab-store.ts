import { canonicalJson, subViewKey, tabKey, type SessionTab, type Tab } from "@ivin/contracts/tab"
import { gatherGroups, type TabGroup, type TabGroupColor } from "@ivin/contracts/tab-groups"
import { Effect, Layer } from "effect"
import { Database } from "../../../shared/adapters/database.ts"
import type { TabRef } from "../rules/tab-refs.ts"
import { type StoredSubView, TabStore } from "../usecases/tab-store.ts"

interface TabRow {
  rowid: number
  session_id: string | null
  view: string | null
  params: string | null
  project_path: string
  group_id: string | null
}

const TAB_COLUMNS = "rowid, session_id, view, params, project_path, group_id"

const toTab = (row: TabRow): Tab =>
  row.session_id === null
    ? {
        kind: "page",
        page: { view: row.view ?? "", params: JSON.parse(row.params ?? "{}") },
        projectPath: row.project_path,
      }
    : { kind: "session", sessionId: row.session_id, projectPath: row.project_path }

interface GroupRow {
  id: string
  name: string
  color: TabGroupColor
  folded: number
}

const toGroup = (row: GroupRow, keys: readonly string[]): TabGroup => ({
  id: row.id,
  name: row.name,
  color: row.color,
  folded: row.folded === 1,
  keys,
})

interface SelectedRow {
  selected_session_id: string | null
  selected_page_view: string | null
  selected_page_params: string | null
}

const toSelected = (row: SelectedRow | undefined): TabRef | null => {
  if (row?.selected_session_id != null)
    return { kind: "session", sessionId: row.selected_session_id }
  if (row?.selected_page_view != null) {
    return {
      kind: "page",
      page: { view: row.selected_page_view, params: JSON.parse(row.selected_page_params ?? "{}") },
    }
  }
  return null
}

interface SubViewRow {
  view: string
  params: string
  working_folder: string
  selected: number
}

const toStoredSubView = (row: SubViewRow): StoredSubView => ({
  subView: { view: row.view, params: JSON.parse(row.params) },
  workingFolder: row.working_folder,
  selected: row.selected === 1,
})

export const layerSqliteTabStore = Layer.effect(TabStore)(
  Effect.gen(function* () {
    const db = yield* Database
    const rowsOf = (projectPath: string) =>
      db
        .prepare(`SELECT ${TAB_COLUMNS} FROM tabs WHERE project_path = ? ORDER BY position`)
        .all(projectPath) as unknown as TabRow[]
    // Their rows in `closed_tab_groups` go with them.
    const deleteEmptyGroups = () =>
      db.exec(
        "DELETE FROM tab_groups WHERE id NOT IN (SELECT group_id FROM tabs WHERE group_id IS NOT NULL)",
      )
    return {
      find: (sessionId) =>
        Effect.sync(() => {
          const row = db
            .prepare(`SELECT ${TAB_COLUMNS} FROM tabs WHERE session_id = ?`)
            .get(sessionId) as TabRow | undefined
          return row ? (toTab(row) as SessionTab) : null
        }),
      listByProject: (projectPath) => Effect.sync(() => rowsOf(projectPath).map(toTab)),
      selectedOf: (projectPath) =>
        Effect.sync(() =>
          toSelected(
            db
              .prepare(
                "SELECT selected_session_id, selected_page_view, selected_page_params FROM open_projects WHERE path = ?",
              )
              .get(projectPath) as SelectedRow | undefined,
          ),
        ),
      append: (tab) =>
        Effect.sync(() => {
          db.prepare(
            `INSERT INTO tabs (session_id, view, params, project_path, position)
             VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(position) + 1, 0) FROM tabs WHERE project_path = ?))`,
          ).run(
            tab.kind === "session" ? tab.sessionId : null,
            tab.kind === "page" ? tab.page.view : null,
            tab.kind === "page" ? canonicalJson(tab.page.params) : null,
            tab.projectPath,
            tab.projectPath,
          )
        }),
      remove: (sessionId) =>
        Effect.sync(() => {
          db.prepare("DELETE FROM sub_views WHERE session_id = ?").run(sessionId)
          // A session closed twice keeps its group; one closed outside any group forgets an earlier one.
          db.prepare(
            "DELETE FROM closed_tab_groups WHERE session_id IN (SELECT session_id FROM tabs WHERE session_id = ?)",
          ).run(sessionId)
          db.prepare(
            `INSERT INTO closed_tab_groups (session_id, group_id)
             SELECT session_id, group_id FROM tabs WHERE session_id = ? AND group_id IS NOT NULL`,
          ).run(sessionId)
          db.prepare("DELETE FROM tabs WHERE session_id = ?").run(sessionId)
          deleteEmptyGroups()
        }),
      removePage: (projectPath, page) =>
        Effect.sync(() => {
          db.prepare("DELETE FROM tabs WHERE project_path = ? AND view = ? AND params = ?").run(
            projectPath,
            page.view,
            canonicalJson(page.params),
          )
          deleteEmptyGroups()
        }),
      sessionIds: Effect.sync(() =>
        (
          db.prepare("SELECT session_id FROM tabs WHERE session_id IS NOT NULL").all() as {
            session_id: string
          }[]
        ).map((row) => row.session_id),
      ),
      removeByProject: (projectPath) =>
        Effect.sync(() => {
          db.prepare(
            "DELETE FROM sub_views WHERE session_id IN (SELECT session_id FROM tabs WHERE project_path = ?)",
          ).run(projectPath)
          db.prepare("DELETE FROM tabs WHERE project_path = ?").run(projectPath)
          deleteEmptyGroups()
        }),
      barOf: (projectPath) =>
        Effect.sync(() => {
          const tabs = rowsOf(projectPath).map((row) => ({
            key: tabKey(toTab(row)),
            groupId: row.group_id,
          }))
          const groups = db
            .prepare("SELECT id, name, color, folded FROM tab_groups WHERE project_path = ?")
            .all(projectPath) as unknown as GroupRow[]
          return gatherGroups({
            keys: tabs.map(({ key }) => key),
            groups: groups.map((row) =>
              toGroup(
                row,
                tabs.flatMap(({ key, groupId }) => (groupId === row.id ? [key] : [])),
              ),
            ),
          })
        }),
      setBar: (projectPath, { keys, groups }) =>
        Effect.sync(() => {
          const rowids = new Map(rowsOf(projectPath).map((row) => [tabKey(toTab(row)), row.rowid]))
          const groupIds = new Map(groups.flatMap(({ id, keys }) => keys.map((key) => [key, id])))
          const update = db.prepare("UPDATE tabs SET position = ?, group_id = ? WHERE rowid = ?")
          keys.forEach((key, position) => {
            const rowid = rowids.get(key)
            if (rowid !== undefined) update.run(position, groupIds.get(key) ?? null, rowid)
          })
          const save = db.prepare(
            `INSERT INTO tab_groups (id, project_path, name, color, folded) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET name = excluded.name, color = excluded.color, folded = excluded.folded`,
          )
          for (const { id, name, color, folded } of groups)
            save.run(id, projectPath, name, color, Number(folded))
          deleteEmptyGroups()
          db.prepare(
            `DELETE FROM ungrouped_sessions WHERE session_id IN
               (SELECT session_id FROM tabs WHERE project_path = ? AND group_id IS NOT NULL)`,
          ).run(projectPath)
        }),
      closedGroupOf: (sessionId) =>
        Effect.sync(() => {
          const row = db
            .prepare("SELECT group_id FROM closed_tab_groups WHERE session_id = ?")
            .get(sessionId) as { group_id: string } | undefined
          return row?.group_id ?? null
        }),
      isUngrouped: (sessionId) =>
        Effect.sync(
          () =>
            db.prepare("SELECT 1 FROM ungrouped_sessions WHERE session_id = ?").get(sessionId) !==
            undefined,
        ),
      markUngrouped: (sessionIds) =>
        Effect.sync(() => {
          const mark = db.prepare(
            "INSERT OR IGNORE INTO ungrouped_sessions (session_id) VALUES (?)",
          )
          for (const sessionId of sessionIds) mark.run(sessionId)
        }),
      select: (projectPath, tab) =>
        Effect.sync(() => {
          db.prepare(
            `UPDATE open_projects
             SET selected_session_id = ?, selected_page_view = ?, selected_page_params = ?
             WHERE path = ?`,
          ).run(
            tab?.kind === "session" ? tab.sessionId : null,
            tab?.kind === "page" ? tab.page.view : null,
            tab?.kind === "page" ? canonicalJson(tab.page.params) : null,
            projectPath,
          )
        }),
      removePagesOfViews: (views) =>
        Effect.sync(() => {
          const remove = db.prepare("DELETE FROM tabs WHERE view = ?")
          views.forEach((view) => remove.run(view))
          deleteEmptyGroups()
          // A project whose selected page went selects its last remaining tab.
          db.exec(
            `UPDATE open_projects SET
               selected_session_id = (SELECT session_id FROM tabs WHERE project_path = path ORDER BY position DESC LIMIT 1),
               selected_page_view = (SELECT view FROM tabs WHERE project_path = path ORDER BY position DESC LIMIT 1),
               selected_page_params = (SELECT params FROM tabs WHERE project_path = path ORDER BY position DESC LIMIT 1)
             WHERE selected_page_view IS NOT NULL AND NOT EXISTS (
               SELECT 1 FROM tabs WHERE project_path = path AND view = selected_page_view AND params = selected_page_params
             )`,
          )
        }),
      subViewsOf: (sessionId) =>
        Effect.sync(() =>
          (
            db
              .prepare(
                "SELECT view, params, working_folder, selected FROM sub_views WHERE session_id = ? AND side = 0 ORDER BY position",
              )
              .all(sessionId) as unknown as SubViewRow[]
          ).map(toStoredSubView),
        ),
      appendSubView: (sessionId, subView, workingFolder) =>
        Effect.sync(() => {
          db.prepare(
            // Replaces an equal view of the side column.
            `INSERT OR REPLACE INTO sub_views (session_id, position, view, params, working_folder)
             VALUES (?, (SELECT COALESCE(MAX(position) + 1, 0) FROM sub_views WHERE session_id = ?), ?, ?, ?)`,
          ).run(sessionId, sessionId, subView.view, canonicalJson(subView.params), workingFolder)
        }),
      removeSubView: (sessionId, subView) =>
        Effect.sync(() => {
          db.prepare("DELETE FROM sub_views WHERE session_id = ? AND view = ? AND params = ?").run(
            sessionId,
            subView.view,
            canonicalJson(subView.params),
          )
        }),
      setSubViewOrder: (sessionId, keys) =>
        Effect.sync(() => {
          const update = db.prepare(
            "UPDATE sub_views SET position = ? WHERE session_id = ? AND view = ? AND params = ?",
          )
          const stored = db
            .prepare("SELECT view, params FROM sub_views WHERE session_id = ? AND side = 0")
            .all(sessionId) as unknown as Pick<SubViewRow, "view" | "params">[]
          const byKey = new Map(
            stored.map((row) => [
              subViewKey({ view: row.view, params: JSON.parse(row.params) }),
              row,
            ]),
          )
          keys.forEach((key, position) => {
            const row = byKey.get(key)
            if (row !== undefined) update.run(position, sessionId, row.view, row.params)
          })
        }),
      selectSubView: (sessionId, subView) =>
        Effect.sync(() => {
          db.prepare(
            "UPDATE sub_views SET selected = (view = ? AND params = ?) WHERE session_id = ?",
          ).run(
            subView?.view ?? "",
            subView === null ? "" : canonicalJson(subView.params),
            sessionId,
          )
        }),
      layoutOf: (sessionId) =>
        Effect.sync(() => {
          const row = db
            .prepare("SELECT full_width, session_tab_selected FROM tabs WHERE session_id = ?")
            .get(sessionId) as { full_width: number; session_tab_selected: number } | undefined
          return {
            fullWidth: row?.full_width === 1,
            sessionTabSelected: row?.session_tab_selected === 1,
          }
        }),
      setLayout: (sessionId, layout) =>
        Effect.sync(() => {
          db.prepare(
            "UPDATE tabs SET full_width = ?, session_tab_selected = ? WHERE session_id = ?",
          ).run(Number(layout.fullWidth), Number(layout.sessionTabSelected), sessionId)
        }),
      removeSubViewsOfViews: (views) =>
        Effect.sync(() => {
          const remove = db.prepare("DELETE FROM sub_views WHERE view = ?")
          views.forEach((view) => remove.run(view))
          // A tab with sub-views always has one selected.
          db.exec(
            `UPDATE sub_views SET selected = 1 WHERE (session_id, position) IN (
               SELECT session_id, MAX(position) FROM sub_views WHERE side = 0 GROUP BY session_id HAVING SUM(selected) = 0
             )`,
          )
        }),
      sideViewsOf: (sessionId) =>
        Effect.sync(() =>
          (
            db
              .prepare(
                "SELECT view, params, folded FROM sub_views WHERE session_id = ? AND side = 1 ORDER BY position",
              )
              .all(sessionId) as { view: string; params: string; folded: number }[]
          ).map((row) => ({
            view: { view: row.view, params: JSON.parse(row.params) },
            folded: row.folded === 1,
          })),
        ),
      appendSideView: (sessionId, view, workingFolder) =>
        Effect.sync(() => {
          db.prepare(
            `INSERT INTO sub_views (session_id, position, view, params, working_folder, side)
             VALUES (?, (SELECT COALESCE(MAX(position) + 1, 0) FROM sub_views WHERE session_id = ?), ?, ?, ?, 1)`,
          ).run(sessionId, sessionId, view.view, canonicalJson(view.params), workingFolder)
        }),
      foldSideView: (sessionId, view, folded) =>
        Effect.sync(() => {
          db.prepare(
            "UPDATE sub_views SET folded = ? WHERE session_id = ? AND view = ? AND params = ? AND side = 1",
          ).run(Number(folded), sessionId, view.view, canonicalJson(view.params))
        }),
      isSideColumnHidden: (sessionId) =>
        Effect.sync(() => {
          const row = db
            .prepare("SELECT side_column_hidden FROM tabs WHERE session_id = ?")
            .get(sessionId) as { side_column_hidden: number } | undefined
          return row?.side_column_hidden === 1
        }),
      setSideColumnHidden: (sessionId, hidden) =>
        Effect.sync(() => {
          db.prepare("UPDATE tabs SET side_column_hidden = ? WHERE session_id = ?").run(
            Number(hidden),
            sessionId,
          )
        }),
      removeSubViewsOutside: (sessionId, workingFolder) =>
        Effect.sync(() => {
          db.prepare("DELETE FROM sub_views WHERE session_id = ? AND working_folder <> ?").run(
            sessionId,
            workingFolder,
          )
        }),
    }
  }),
)
