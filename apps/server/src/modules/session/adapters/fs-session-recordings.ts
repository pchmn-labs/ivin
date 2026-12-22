import { access, appendFile, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Effect, Layer } from "effect"
import { type RecordingFile, recordingTail, recordingsToDelete } from "../rules/recording-limits.ts"
import { SessionRecordings } from "../usecases/session-recordings.ts"

export interface RecordingLimits {
  readonly fileBytes: number
  readonly folderBytes: number
  readonly flushMs: number
}

const defaultLimits: RecordingLimits = {
  fileBytes: 20 * 1024 * 1024,
  folderBytes: 500 * 1024 * 1024,
  flushMs: 1000,
}

const EXTENSION = ".jsonl"

export const layerFsSessionRecordings = (folder: string, limits: RecordingLimits = defaultLimits) =>
  Layer.effect(SessionRecordings)(
    Effect.gen(function* () {
      const pathOf = (sessionId: string) => join(folder, `${sessionId}${EXTENSION}`)
      const pending = new Map<string, string[]>()
      // An agent killed with its session may still flush lines it had written.
      const removed = new Set<string>()
      let timer: NodeJS.Timeout | null = null
      // Writes run one after another, so a trim never races an append to the same file.
      let writing: Promise<void> = Promise.resolve()
      // A long run would otherwise keep the folder past its limit until the next run starts.
      let writtenSincePrune = 0

      const write = async (sessionId: string, lines: readonly string[]) => {
        const path = pathOf(sessionId)
        await mkdir(folder, { recursive: true, mode: 0o700 })
        const text = `${lines.join("\n")}\n`
        await appendFile(path, text, { mode: 0o600 })
        writtenSincePrune += Buffer.byteLength(text)
        if ((await stat(path)).size <= limits.fileBytes) return
        // Down to half, so a long session is not rewritten at each flush.
        await writeFile(path, recordingTail(await readFile(path), limits.fileBytes / 2))
      }
      const flush = () => {
        if (timer !== null) clearTimeout(timer)
        timer = null
        const batch = [...pending]
        pending.clear()
        writing = writing.then(async () => {
          for (const [sessionId, lines] of batch) await write(sessionId, lines).catch(() => {})
          if (writtenSincePrune > limits.folderBytes / 10) await pruneFolder().catch(() => {})
        })
        return writing
      }
      yield* Effect.addFinalizer(() => Effect.promise(flush))

      const listFiles = async (): Promise<RecordingFile[]> => {
        const names = (await readdir(folder).catch(() => [])).filter((name) =>
          name.endsWith(EXTENSION),
        )
        const files = await Promise.all(
          names.map((name) =>
            stat(join(folder, name)).then(
              ({ size, mtimeMs }) => ({ name, size, modifiedAt: mtimeMs }),
              () => null,
            ),
          ),
        )
        return files.filter((file) => file !== null)
      }

      const pruneFolder = async () => {
        writtenSincePrune = 0
        const deleted = recordingsToDelete(await listFiles(), limits.folderBytes)
        await Promise.all(deleted.map((name) => rm(join(folder, name), { force: true })))
      }

      return {
        append: (sessionId, line) => {
          if (removed.has(sessionId)) return
          const lines = pending.get(sessionId)
          if (lines) lines.push(line)
          else pending.set(sessionId, [line])
          timer ??= setTimeout(() => void flush(), limits.flushMs)
        },
        prune: Effect.promise(async () => {
          await writing
          await pruneFolder()
        }).pipe(Effect.ignoreCause({ log: "Warn" })),
        find: (sessionId) =>
          Effect.promise(async () => {
            await flush()
            return access(pathOf(sessionId)).then(
              () => pathOf(sessionId),
              () => null,
            )
          }),
        remove: (sessionId) =>
          Effect.promise(async () => {
            removed.add(sessionId)
            pending.delete(sessionId)
            await writing
            await rm(pathOf(sessionId), { force: true })
          }).pipe(Effect.ignoreCause({ log: "Warn" })),
      }
    }),
  )
