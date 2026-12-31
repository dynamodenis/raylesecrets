import { randomBytes } from 'node:crypto'

import { createServerFn } from '@tanstack/react-start'
import { getRequestUrl } from '@tanstack/react-start/server'
import { and, asc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'

import { getDb } from '#/db/index'
import { productImages, products } from '#/db/schema'
import {
  MAX_ALT_LENGTH,
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  PHOTO_PATH,
} from '#/lib/photo'
import { assertAdmin } from '#/server/auth'
import { photoBucket, photoFiles, pictureType } from '#/server/photo-store'

type Result = { ok: true } | { ok: false; message: string }

const id = z.number().int().positive()
const alt = z.string().trim().max(MAX_ALT_LENGTH)

const uploadSchema = z.object({
  productId: z.coerce.number().int().positive(),
  alt,
  width: z.coerce.number().int().min(1).max(4000),
  height: z.coerce.number().int().min(1).max(8000),
  widths: z
    .string()
    .transform((value) => value.split(',').map(Number))
    .pipe(z.array(z.number().int().min(1).max(4000)).min(1).max(4)),
})

/**
 * Saves one photo. The browser has already resized it and sends every size as
 * `photo-<width>`, plus `og`, the picture shown when the link is shared.
 */
export const uploadProductPhoto = createServerFn({ method: 'POST' })
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error('Expected a form')
    return data
  })
  .handler(async ({ data }): Promise<Result> => {
    assertAdmin()

    // A local copy has its own empty storage but usually the live database, so
    // a photo added there would be broken on the live site.
    const host = getRequestUrl().hostname
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
      return {
        ok: false,
        message: 'Photos can only be added on the live site, not on localhost.',
      }
    }
    const bucket = photoBucket()
    if (!bucket) {
      return { ok: false, message: 'Photo storage is not connected.' }
    }

    const unreadable: Result = {
      ok: false,
      message: 'That photo could not be read. Please try another one.',
    }
    const fields = uploadSchema.safeParse(Object.fromEntries(data))
    if (!fields.success) return unreadable
    const { productId, widths, ...details } = fields.data

    const photoId = randomBytes(16).toString('base64url')
    const files: Array<{ key: string; body: ArrayBuffer; type: string }> = []
    for (const [field, key] of [
      ...widths.map((width) => [`photo-${width}`, `${photoId}-${width}.webp`]),
      ['og', `${photoId}-og.jpg`],
    ]) {
      const file = data.get(field)
      if (!(file instanceof File)) return unreadable
      if (file.size > MAX_PHOTO_BYTES) {
        return { ok: false, message: 'That photo is too large.' }
      }
      const body = await file.arrayBuffer()
      const type = pictureType(body)
      if (!type) return unreadable
      files.push({ key, body, type })
    }

    const db = getDb()
    const [product, existing] = await Promise.all([
      db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.id, productId)),
      db
        .select({ id: productImages.id })
        .from(productImages)
        .where(eq(productImages.productId, productId)),
    ])
    if (product.length === 0) {
      return { ok: false, message: 'That product no longer exists.' }
    }
    if (existing.length >= MAX_PHOTOS) {
      return {
        ok: false,
        message: `A product can have up to ${MAX_PHOTOS} photos. Delete one first.`,
      }
    }

    try {
      await Promise.all(
        files.map(({ key, body, type }) =>
          bucket.put(key, body, { httpMetadata: { contentType: type } }),
        ),
      )
      await db.insert(productImages).values({
        ...details,
        productId,
        widths,
        src: `${PHOTO_PATH}${photoId}`,
        sortOrder: sql`(select coalesce(max(sort_order), -1) + 1 from product_images where product_id = ${productId})`,
      })
    } catch (error) {
      // Don't leave files behind that no product uses.
      await bucket.delete(files.map(({ key }) => key)).catch(() => undefined)
      throw error
    }
    return { ok: true }
  })

/** Puts a product's photos in the given order. The first is the main one. */
export const orderProductPhotos = createServerFn({ method: 'POST' })
  .validator(z.object({ productId: id, ids: z.array(id).min(1).max(100) }))
  .handler(async ({ data }): Promise<Result> => {
    assertAdmin()
    const db = getDb()
    const current = await db
      .select({ id: productImages.id })
      .from(productImages)
      .where(eq(productImages.productId, data.productId))
    const wanted = new Set(data.ids)
    if (
      wanted.size !== data.ids.length ||
      current.length !== wanted.size ||
      current.some((row) => !wanted.has(row.id))
    ) {
      return {
        ok: false,
        message: 'The photos have changed. Refresh the page and try again.',
      }
    }
    const [first, ...rest] = data.ids.map((photoId, sortOrder) =>
      db
        .update(productImages)
        .set({ sortOrder })
        .where(eq(productImages.id, photoId)),
    )
    await db.batch([first, ...rest])
    return { ok: true }
  })

export const describeProductPhoto = createServerFn({ method: 'POST' })
  .validator(z.object({ id, alt }))
  .handler(async ({ data }): Promise<Result> => {
    assertAdmin()
    const updated = await getDb()
      .update(productImages)
      .set({ alt: data.alt })
      .where(eq(productImages.id, data.id))
      .returning({ id: productImages.id })
    return updated.length > 0
      ? { ok: true }
      : { ok: false, message: 'That photo no longer exists.' }
  })

export const deleteProductPhoto = createServerFn({ method: 'POST' })
  .validator(z.object({ id, productId: id }))
  .handler(async ({ data }): Promise<Result> => {
    assertAdmin()
    const db = getDb()
    const removed = (
      await db
        .delete(productImages)
        .where(
          and(
            eq(productImages.id, data.id),
            eq(productImages.productId, data.productId),
          ),
        )
        .returning({ src: productImages.src, widths: productImages.widths })
    ).at(0)
    if (!removed) return { ok: true }

    // The files go too, unless another product shows the same photo.
    const files = photoFiles(removed)
    if (files.length > 0) {
      const shared = await db
        .select({ id: productImages.id })
        .from(productImages)
        .where(eq(productImages.src, removed.src))
        .limit(1)
      if (shared.length === 0) {
        // The photo is already gone from the shop; a leftover file does no harm.
        await photoBucket()
          ?.delete(files)
          .catch(() => console.error('Could not delete photo files'))
      }
    }
    return { ok: true }
  })

export function loadProductPhotos(productId: number) {
  return getDb()
    .select({
      id: productImages.id,
      src: productImages.src,
      widths: productImages.widths,
      alt: productImages.alt,
    })
    .from(productImages)
    .where(eq(productImages.productId, productId))
    .orderBy(asc(productImages.sortOrder), asc(productImages.id))
}
