import { ProjectIconFolder } from "../modules/project/usecases/project-icon-files.ts"
import { layerHarnesses, layerScripted } from "@ivin/harness"
import { MessageChannel } from "node:worker_threads"
import { Effect, Layer } from "effect"
import { expect, test } from "vitest"
import { layerServices } from "../rpc/handlers.ts"
import { serveOverPort } from "../rpc/serve.ts"
import { layerDatabase } from "./adapters/database.ts"
import { layerKeybindingsFileOf } from "../modules/keybinding/usecases/keybindings-file.ts"
import { layerSettingsFileOf } from "../modules/setting/usecases/settings-file.ts"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { WorkingFolderRoot } from "../modules/project/usecases/working-folder-root.ts"
import { ImageFolder } from "../modules/transcript/usecases/image-folder.ts"
import { FileFolder } from "../modules/transcript/usecases/file-folder.ts"
import { testServerInfo } from "../rpc/test-server-info.ts"

test("serves the rpc group over a message port", async () => {
  const { port1, port2 } = new MessageChannel()
  const reply = new Promise<unknown>((resolve) => port2.once("message", resolve))

  const server = serveOverPort(
    {
      onMessage: (handler) => port1.on("message", handler),
      postMessage: (data) => port1.postMessage(data),
    },
    testServerInfo,
  )

  await Effect.runPromise(
    Effect.gen(function* () {
      yield* Layer.build(
        server.pipe(
          Layer.provide(layerServices),
          Layer.provide(layerDatabase(":memory:")),
          Layer.provide(
            Layer.succeed(ImageFolder)({ path: mkdtempSync(join(tmpdir(), "ivin-images-")) }),
          ),
          Layer.provide(
            Layer.succeed(FileFolder)({ path: mkdtempSync(join(tmpdir(), "ivin-files-")) }),
          ),
          Layer.provide(
            Layer.succeed(ProjectIconFolder)({
              path: mkdtempSync(join(tmpdir(), "ivin-project-icons-")),
            }),
          ),
          Layer.provide(
            Layer.succeed(WorkingFolderRoot)({
              path: mkdtempSync(join(tmpdir(), "ivin-worktrees-")),
            }),
          ),
          Layer.provide(layerKeybindingsFileOf([])),
          Layer.provide(layerSettingsFileOf([])),
          Layer.provide(layerHarnesses([layerScripted([])])),
        ),
      )
      port2.postMessage(
        JSON.stringify({
          _tag: "Request",
          id: "1",
          tag: "server.getVersion",
          payload: null,
          headers: [],
        }),
      )
      const response = JSON.parse((yield* Effect.promise(() => reply)) as string)
      expect(response).toEqual({
        _tag: "Exit",
        requestId: "1",
        exit: { _tag: "Success", value: { version: "1.2.3" } },
      })
    }).pipe(Effect.scoped),
  )
  port1.close()
  port2.close()
})
