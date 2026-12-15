import type { UserMessage } from "../../../shared/harness-provider.ts"

export type PromptBlock =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "image"; readonly mimeType: string; readonly data: string }

// Messages sent while a turn ran go out together as the next turn's prompt.
export const promptBlocks = (
  messages: readonly UserMessage[],
  takesImages: boolean,
): PromptBlock[] =>
  messages.flatMap((message) => [
    { type: "text" as const, text: message.text },
    ...(takesImages
      ? message.images.map((image) => ({
          type: "image" as const,
          mimeType: image.mediaType,
          data: image.base64,
        }))
      : []),
  ])
