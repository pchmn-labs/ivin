import type { ImageRef } from "@ivin/contracts/transcript"
import type { DraftImage } from "@ivin/plugin-api/ui"
import { Effect } from "effect"
import { storedImageUrl } from "../../transcript/rules/image-url.ts"
import { bytesToBase64 } from "../rules/draft.ts"

// Null when the file cannot be read.
export const readStoredImage = (sessionId: string, image: ImageRef) =>
  Effect.tryPromise(async (signal): Promise<DraftImage> => {
    const response = await fetch(storedImageUrl(sessionId, image), { signal })
    if (!response.ok) throw new Error(`image ${image.id}: ${response.status}`)
    return {
      id: crypto.randomUUID(),
      number: image.number,
      mediaType: image.mediaType,
      base64: bytesToBase64(new Uint8Array(await response.arrayBuffer())),
      name: "Image",
    }
  }).pipe(Effect.orElseSucceed(() => null))
