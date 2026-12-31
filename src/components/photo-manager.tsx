import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'

import { Notice, adminInput } from '#/components/admin-ui'
import { ConfirmDialog } from '#/components/confirm-dialog'
import { MAX_ALT_LENGTH, MAX_PHOTOS } from '#/lib/photo'
import { photoForm } from '#/lib/resize-photo'
import {
  deleteProductPhoto,
  describeProductPhoto,
  orderProductPhotos,
  uploadProductPhoto,
} from '#/server/photos'

type Photo = { id: number; src: string; widths: Array<number>; alt: string }

const smallButton =
  'min-h-11 text-sm text-plum underline underline-offset-4 disabled:opacity-40'

/** The photos of one product: add, describe, reorder and delete. */
export function PhotoManager({
  productId,
  photos,
  defaultAlt,
}: {
  productId: number
  photos: Array<Photo>
  defaultAlt: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  /** Runs one change, shows what went wrong, then reloads the photos. */
  async function run(
    label: string,
    change: () => Promise<{ ok: true } | { ok: false; message: string }>,
  ) {
    setError(null)
    setBusy(label)
    try {
      const result = await change()
      if (!result.ok) setError(result.message)
    } catch {
      setError('That did not work. Please check your connection and try again.')
    } finally {
      await router.invalidate()
      setBusy(null)
    }
  }

  async function onFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.target
    const files = [...(input.files ?? [])]
    if (files.length === 0) return
    await run('Adding photos…', async () => {
      for (const [index, file] of files.entries()) {
        setBusy(`Adding photo ${index + 1} of ${files.length}…`)
        let form: FormData
        try {
          form = await photoForm(file, productId, defaultAlt)
        } catch {
          return {
            ok: false,
            message: `"${file.name}" could not be opened. Please use a JPEG, PNG or WebP photo.`,
          }
        }
        const result = await uploadProductPhoto({ data: form })
        if (!result.ok) return result
      }
      return { ok: true }
    })
    // So the same file can be chosen again.
    input.value = ''
  }

  function move(from: number, to: number) {
    const ids = photos.map((photo) => photo.id)
    ids.splice(to, 0, ...ids.splice(from, 1))
    return run('Saving the order…', () =>
      orderProductPhotos({ data: { productId, ids } }),
    )
  }

  function remove(photo: Photo) {
    void run('Deleting…', () =>
      deleteProductPhoto({ data: { id: photo.id, productId } }),
    )
  }

  const full = photos.length >= MAX_PHOTOS

  return (
    <section
      aria-labelledby="photos-heading"
      className="mt-6 max-w-3xl border border-lilac-line bg-white p-5"
    >
      <h2 id="photos-heading" className="text-2xl">
        Photos
      </h2>
      <p className="mt-1 text-sm text-ink-muted">
        The first photo is the main one. Changes here are saved straight away.
      </p>

      {photos.length > 0 && (
        <ul className="mt-4 divide-y divide-lilac-line">
          {photos.map((photo, index) => (
            <li key={photo.id} className="flex gap-4 py-4">
              <img
                src={`${photo.src}-${photo.widths[0]}.webp`}
                alt=""
                loading="lazy"
                className="size-24 shrink-0 border border-lilac-line object-contain"
              />
              <div className="min-w-0 flex-1">
                <PhotoText
                  key={photo.alt}
                  photo={photo}
                  number={index + 1}
                  disabled={busy !== null}
                  onSave={(alt) =>
                    run('Saving…', () =>
                      describeProductPhoto({ data: { id: photo.id, alt } }),
                    )
                  }
                />
                <div className="mt-1 flex flex-wrap items-center gap-x-5">
                  {index === 0 ? (
                    <span className="text-sm font-medium text-ink">
                      Main photo
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={smallButton}
                        disabled={busy !== null}
                        onClick={() => void move(index, 0)}
                        aria-label={`Make photo ${index + 1} the main photo`}
                      >
                        Make main
                      </button>
                      <button
                        type="button"
                        className={smallButton}
                        disabled={busy !== null}
                        onClick={() => void move(index, index - 1)}
                        aria-label={`Move photo ${index + 1} up`}
                      >
                        Move up
                      </button>
                    </>
                  )}
                  {index < photos.length - 1 && (
                    <button
                      type="button"
                      className={smallButton}
                      disabled={busy !== null}
                      onClick={() => void move(index, index + 1)}
                      aria-label={`Move photo ${index + 1} down`}
                    >
                      Move down
                    </button>
                  )}
                  <ConfirmDialog
                    title="Delete this photo?"
                    description="It will be removed from the shop. This cannot be undone."
                    confirmLabel="Delete photo"
                    cancelLabel="Keep photo"
                    onConfirm={() => remove(photo)}
                    trigger={
                      <button
                        type="button"
                        className="min-h-11 text-sm text-destructive underline underline-offset-4 disabled:opacity-40"
                        disabled={busy !== null}
                        aria-label={`Delete photo ${index + 1}`}
                      >
                        Delete
                      </button>
                    }
                  >
                    <img
                      src={`${photo.src}-${photo.widths[0]}.webp`}
                      alt={photo.alt}
                      className="mx-auto mt-4 h-40 max-w-full border border-lilac-line object-contain"
                    />
                  </ConfirmDialog>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 space-y-3">
        <label htmlFor="add-photos" className="font-medium">
          Add photos
        </label>
        <input
          id="add-photos"
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          disabled={busy !== null || full}
          onChange={(event) => void onFiles(event)}
          className={adminInput}
        />
        {full && (
          <p className="text-sm text-ink-muted">
            This product has the most photos allowed ({MAX_PHOTOS}).
          </p>
        )}
        <p role="status" className="text-sm text-ink-muted">
          {busy}
        </p>
        <Notice kind="error">{error}</Notice>
      </div>
    </section>
  )
}

function PhotoText({
  photo,
  number,
  disabled,
  onSave,
}: {
  photo: Photo
  number: number
  disabled: boolean
  onSave: (alt: string) => Promise<void>
}) {
  const [alt, setAlt] = useState(photo.alt)
  const inputId = `photo-alt-${photo.id}`
  return (
    <>
      <label htmlFor={inputId} className="text-sm font-medium">
        Description of photo {number}
      </label>
      <div className="flex items-center gap-3">
        <input
          id={inputId}
          className={adminInput}
          maxLength={MAX_ALT_LENGTH}
          value={alt}
          onChange={(event) => setAlt(event.target.value)}
        />
        {alt.trim() !== photo.alt && (
          <button
            type="button"
            className={smallButton}
            disabled={disabled}
            onClick={() => void onSave(alt)}
          >
            Save
          </button>
        )}
      </div>
    </>
  )
}
