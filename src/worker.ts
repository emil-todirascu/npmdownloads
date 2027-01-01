import { readView } from './view'

type Env = { ASSETS: { fetch(url: URL): Promise<Response> } }

// Cloudflare serves matching static assets first, including the homepage.
export default {
  async fetch(request: Request, { ASSETS }: Env) {
    const url = new URL(request.url)
    if (!/^\/(compare|embed)\//.test(url.pathname))
      return new Response('Page not found', { status: 404 })

    const view = readView(url)
    const page = await ASSETS.fetch(new URL('/', url))
    // Clearing the selection leaves the user at /compare/.
    if (url.pathname === '/compare/' || (view.names.length && !view.rejected))
      return page

    // Keep search available for broken comparison links.
    return new Response(page.body, { status: 404, headers: page.headers })
  },
}
