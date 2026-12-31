import { getRequest } from '@tanstack/react-start/server'

import { PHOTO_PATH } from '#/lib/photo'

/** The parts of a Cloudflare R2 bucket this site uses. */
type PhotoBucket = {
  get: (key: string) => Promise<{
    body: ReadableStream
    httpEtag: string
    httpMetadata?: { contentType?: string }
  } | null>
  put: (
    key: string,
    value: ArrayBuffer,
    options: { httpMetadata: { contentType: string } },
  ) => Promise<unknown>
  delete: (keys: Array<string>) => Promise<void>
}
type Bindings = { PHOTOS?: PhotoBucket }

/**
 * The R2 bucket holding uploaded photos (connected in wrangler.jsonc). Null
 * where it is not connected. Cloudflare hands it over with each request; the
 * local dev server keeps it in a global instead.
 */
export function photoBucket() {
  const request = getRequest() as Request & {
    runtime?: { cloudflare?: { env?: Bindings } }
  }
  const local = globalThis as { __env__?: Bindings }
  return (
    request.runtime?.cloudflare?.env?.PHOTOS ?? local.__env__?.PHOTOS ?? null
  )
}

/**
 * The picture type, read from the first bytes of the file and not from what
 * the browser claims. Anything other than WebP or JPEG is refused.
 */
export function pictureType(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer, 0, Math.min(12, buffer.byteLength))
  const text = String.fromCharCode(...bytes)
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP')
    return 'image/webp'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg'
  return null
}

const FILE_NAME = /^[A-Za-z0-9_-]{16,40}-(?:\d{1,4}\.webp|og\.jpg)$/

export async function servePhoto(file: string) {
  const photo = FILE_NAME.test(file) ? await photoBucket()?.get(file) : null
  if (!photo) return new Response('Not found', { status: 404 })
  return new Response(photo.body, {
    headers: {
      // Photos from phones that cannot make WebP are JPEG inside, whatever the
      // name says. Browsers go by this header.
      'Content-Type': photo.httpMetadata?.contentType ?? 'image/webp',
      'X-Content-Type-Options': 'nosniff',
      // A new upload always gets a new name, so a file never changes.
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: photo.httpEtag,
    },
  })
}

/** The files behind an uploaded photo; none for images that are in the code. */
export function photoFiles(image: { src: string; widths: Array<number> }) {
  if (!image.src.startsWith(PHOTO_PATH)) return []
  const id = image.src.slice(PHOTO_PATH.length)
  return [...image.widths.map((width) => `${id}-${width}.webp`), `${id}-og.jpg`]
}
