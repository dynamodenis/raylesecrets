// Rules for uploaded product photos, shared by the browser and the server.

/** Uploaded photos live at /photos/<id>-<width>.webp and /photos/<id>-og.jpg */
export const PHOTO_PATH = '/photos/'

/** Each photo is saved at these widths, or its own width if it is smaller. */
export const PHOTO_WIDTHS = [400, 800]

export const MAX_PHOTOS = 10
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024
export const MAX_ALT_LENGTH = 200
