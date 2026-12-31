import { createFileRoute } from '@tanstack/react-router'

import { servePhoto } from '#/server/photo-store'

// Product photos uploaded in the admin, read from Cloudflare R2.
export const Route = createFileRoute('/photos/$file')({
  server: {
    handlers: {
      GET: ({ params }) => servePhoto(params.file),
    },
  },
})
