import { AnnotationRpcs } from "@ivin/contracts/annotation"
import { FileRpcs } from "@ivin/contracts/file"
import { Effect, Equal, Stream } from "effect"
import type { RpcClient, RpcClientError } from "effect/rpc"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { folderWatch } from "./watch-folder.ts"

type FileRpcClient = RpcClient.FromGroup<typeof FileRpcs, RpcClientError.RpcClientError>

// Runs `read` once, then again after each batch of changes on disk in `folder`; with
// `pullRequests`, also after each change to the session's annotations, which hold them.
export const rereadOnChange = <A, E>(
  sessionId: string,
  folder: string,
  read: (client: FileRpcClient) => Effect.Effect<A, E>,
  { pullRequests = false }: { readonly pullRequests?: boolean } = {},
) =>
  serverRuntime.atom((get) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* rpcClient(FileRpcs)
        const batches = yield* folderWatch(get, sessionId, folder)
        const changes = Stream.merge(Stream.make(undefined), batches)
        return (
          pullRequests
            ? Stream.merge(
                changes,
                (yield* rpcClient(AnnotationRpcs))["annotation.watch"]({
                  target: { _tag: "session", sessionId },
                }),
              )
            : changes
        ).pipe(
          // A read sees every change before it, so changes during one need a single read after it.
          Stream.buffer({ capacity: 1, strategy: "sliding" }),
          Stream.mapEffect(() => read(client)),
          // A change that leaves the answer as it was would re-render every reader of it.
          Stream.changesWith<A>(Equal.equals),
        )
      }),
    ),
  )
