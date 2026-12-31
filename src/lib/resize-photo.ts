import { PHOTO_WIDTHS } from '#/lib/photo'

// Runs in the browser: turns a photo from a phone or computer into the small
// files the shop needs, so uploads are quick and the server does no image work.

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, quality),
  )
}

function draw(width: number, height: number, background: string) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas')
  context.imageSmoothingQuality = 'high'
  context.fillStyle = background
  context.fillRect(0, 0, width, height)
  return { canvas, context }
}

async function encode(canvas: HTMLCanvasElement) {
  const webp = await toBlob(canvas, 'image/webp', 0.8)
  // Safari cannot make WebP and quietly returns a large PNG instead.
  if (webp?.type === 'image/webp') return webp
  return toBlob(canvas, 'image/jpeg', 0.82)
}

/** The form for uploadProductPhoto. Throws if the file is not a picture. */
export async function photoForm(file: File, productId: number, alt: string) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const { naturalWidth, naturalHeight } = image

    const widths = PHOTO_WIDTHS.filter((width) => width <= naturalWidth)
    if (widths.length === 0) widths.push(naturalWidth)
    const heightFor = (width: number) =>
      Math.max(1, Math.round((naturalHeight * width) / naturalWidth))

    const form = new FormData()
    for (const width of widths) {
      const height = heightFor(width)
      const { canvas, context } = draw(width, height, '#ffffff')
      context.drawImage(image, 0, 0, width, height)
      const blob = await encode(canvas)
      if (!blob) throw new Error('Could not resize')
      form.set(`photo-${width}`, blob, `${width}.webp`)
    }

    // The link preview for WhatsApp and Facebook: the photo on the brand lilac.
    // "multiply" lets the lilac show through a white photo background.
    const { canvas, context } = draw(1200, 630, '#f4effa')
    const scale = Math.min(1060 / naturalWidth, 590 / naturalHeight)
    const [w, h] = [naturalWidth * scale, naturalHeight * scale]
    context.globalCompositeOperation = 'multiply'
    context.drawImage(image, (1200 - w) / 2, (630 - h) / 2, w, h)
    const og = await toBlob(canvas, 'image/jpeg', 0.84)
    if (!og) throw new Error('Could not resize')
    form.set('og', og, 'og.jpg')

    const largest = widths[widths.length - 1]
    form.set('productId', String(productId))
    form.set('alt', alt)
    form.set('width', String(largest))
    form.set('height', String(heightFor(largest)))
    form.set('widths', widths.join(','))
    return form
  } finally {
    URL.revokeObjectURL(url)
  }
}
