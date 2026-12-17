import { Dialog as BaseDialog } from "@base-ui/react/dialog"
import { useAtom, useAtomValue } from "@effect/atom-react"
import { Option } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Fragment, useEffect, useRef } from "react"
import { IconButton } from "../../../core/components/button/button.tsx"
import { Icon } from "../../../core/components/icon/icon.tsx"
import { ImageContextMenu } from "../../file/ui/image-context-menu.tsx"
import { draftOf } from "../../session/atoms/draft.ts"
import { draftImages } from "../../session/rules/draft.ts"
import { deletedImageIdsAtom } from "../atoms/delete-images.ts"
import { type ImageViewerState, imageViewerAtom, shownImageId } from "../atoms/image-viewer.ts"
import { sessionImagesOf } from "../atoms/list-images.ts"
import { imageSrc, thumbnailSrc } from "../atoms/sent-images.ts"
import { isImageDeleted } from "../rules/image-deleted.ts"
import { imageDataUrl } from "../rules/image-url.ts"
import { withoutImageMarkers } from "../rules/message-parts.ts"
import { ImageThumbnail } from "./image-thumbnail.tsx"
import "./image-viewer-dialog.css"

interface Entry {
  readonly id: string
  readonly number: number
  // Images that share a group were sent in the same message.
  readonly group: string
  readonly caption: string
  readonly src: string
  readonly thumbnail: string
  readonly deleted: boolean
}

const quote = (text: string) =>
  `From your message: “${withoutImageMarkers(text).replace(/\s+/g, " ").trim()}”`

const fileName = (src: string) => {
  const path = src.split(/[?#]/)[0] ?? src
  return decodeURIComponent(path.slice(path.lastIndexOf("/") + 1)) || src
}

function useEntries(state: ImageViewerState): ReadonlyArray<Entry> {
  const { sessionId, images } = state
  const draft = useAtomValue(draftOf(sessionId))
  const sent = useAtomValue(sessionImagesOf(sessionId))
  const deletedIds = useAtomValue(deletedImageIdsAtom)
  if (images === "markdown") {
    return [
      {
        id: state.src,
        number: 0,
        group: "markdown",
        caption: state.alt,
        src: state.src,
        thumbnail: state.src,
        deleted: false,
      },
    ]
  }
  if (images === "draft") {
    return draftImages(draft).map((image) => ({
      id: image.id,
      number: image.number,
      group: "draft",
      caption: `${image.name} · Not sent yet`,
      src: imageDataUrl(image),
      thumbnail: imageDataUrl(image),
      deleted: false,
    }))
  }
  return Option.getOrElse(AsyncResult.value(sent), () => []).map((image) => ({
    id: image.id,
    number: image.number,
    group: image.messageId,
    caption: quote(image.messageText),
    src: imageSrc(sessionId, image),
    thumbnail: thumbnailSrc(sessionId, image),
    deleted: isImageDeleted(image, deletedIds),
  }))
}

function Viewer({ state, onStep }: { state: ImageViewerState; onStep: (id: string) => void }) {
  const entries = useEntries(state)
  const shownId = shownImageId(state)
  const index = entries.findIndex((entry) => entry.id === shownId)
  const current = entries[index]
  const single = state.images === "markdown"
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    strip.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [shownId])

  const step = (by: number) => {
    const next = entries[index + by]
    if (next) onStep(next.id)
  }
  const stepRef = useRef(step)
  stepRef.current = step
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // The image's open context menu moves through its items with the arrows.
      if (event.target instanceof Element && event.target.closest('[role="menu"]')) return
      if (event.key === "ArrowLeft") stepRef.current(-1)
      else if (event.key === "ArrowRight") stepRef.current(1)
      else return
      event.preventDefault()
    }
    // In the capture phase: the dialog's popup keeps key events from bubbling to the document.
    document.addEventListener("keydown", onKeyDown, true)
    return () => document.removeEventListener("keydown", onKeyDown, true)
  }, [])

  return (
    <>
      <div className="iv-image-viewer__head">
        <BaseDialog.Title className="iv-image-viewer__title">
          {single
            ? fileName(shownId)
            : current
              ? `Image #${current.number} · ${index + 1} of ${entries.length}`
              : "Images"}
        </BaseDialog.Title>
        <span className="iv-image-viewer__caption">{current?.caption}</span>
        <BaseDialog.Close render={<IconButton icon="x" label="Close" variant="ghost" />} />
      </div>
      <div className="iv-image-viewer__stage">
        {current?.deleted ? (
          <div className="iv-image-viewer__deleted">
            <Icon name="image-broken" size={20} />
            <span className="iv-image-viewer__deleted-title">
              Image #{current.number} was deleted
            </span>
            <span className="iv-image-viewer__deleted-text">
              It was deleted from Settings to free space. The message keeps its text.
            </span>
          </div>
        ) : (
          current && (
            <ImageContextMenu key={current.id} src={current.src}>
              <img className="iv-image-viewer__image" src={current.src} alt="" />
            </ImageContextMenu>
          )
        )}
        {!single && (
          <>
            <span className="iv-image-viewer__step" data-side="previous">
              <IconButton
                icon="arrow-left"
                label="Previous image"
                variant="ghost"
                disabled={index <= 0}
                onClick={() => step(-1)}
              />
            </span>
            <span className="iv-image-viewer__step" data-side="next">
              <IconButton
                icon="arrow-right"
                label="Next image"
                variant="ghost"
                disabled={index < 0 || index >= entries.length - 1}
                onClick={() => step(1)}
              />
            </span>
          </>
        )}
      </div>
      {!single && (
        <div className="iv-image-viewer__strip" ref={strip}>
          {entries.map((entry, i) => (
            <Fragment key={entry.id}>
              {i > 0 && entries[i - 1]?.group !== entry.group && (
                <span className="iv-image-viewer__separator" />
              )}
              <ImageThumbnail
                imageId={entry.id}
                number={entry.number}
                size="sm"
                current={entry.id === shownId}
                deleted={entry.deleted}
                lazy
                src={entry.thumbnail}
                onOpen={() => onStep(entry.id)}
              />
            </Fragment>
          ))}
        </div>
      )}
    </>
  )
}

export default function ImageViewerDialog({ sessionId }: { sessionId: string }) {
  const [state, setState] = useAtom(imageViewerAtom)
  const open = state?.sessionId === sessionId
  const opener = useRef<{ imageId: string; element: HTMLElement | null } | null>(null)
  const focusOnClose = useRef<HTMLElement | null>(null)
  if (!open) opener.current = null
  else if (opener.current === null) {
    const focused = document.activeElement
    opener.current = {
      imageId: shownImageId(state),
      element: focused instanceof HTMLElement ? focused : null,
    }
  }

  // Back to what opened the view, or to the thumbnail of the image it closes on.
  useEffect(() => {
    if (!open || !opener.current) return
    const list = state.images === "draft" ? ".iv-draft-images" : ".iv-message-images"
    const shownId = shownImageId(state)
    focusOnClose.current =
      shownId === opener.current.imageId
        ? opener.current.element
        : (document.querySelector<HTMLElement>(`${list} [data-image-id="${shownId}"]`) ??
          opener.current.element)
  })

  return (
    <BaseDialog.Root open={open} onOpenChange={(next) => !next && setState(null)}>
      <BaseDialog.Portal>
        <BaseDialog.Popup className="iv-image-viewer" aria-label="Images" finalFocus={focusOnClose}>
          {open && state && (
            <Viewer
              state={state}
              onStep={(imageId) => state.images !== "markdown" && setState({ ...state, imageId })}
            />
          )}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
