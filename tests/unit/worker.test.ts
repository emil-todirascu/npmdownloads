import { expect, test } from 'vitest'
import worker from '../../src/worker'

test.each([
  ['/compare/react%2Cvue?interval=daily', 200],
  ['/embed/%40types/node', 200],
  ['/compare/?range=1y', 200],
  ['/react', 404],
  ['/nonsense/foo/bar', 404],
  ['/compare/invalid%20name', 404],
  ['/embed/', 404],
] as const)('serves %s with status %i', async (path, status) => {
  const request = new Request('https://npmdownloads.com' + path)
  const ASSETS = { fetch: async (url: URL) => new Response(url.pathname) }
  const response = await worker.fetch(request, { ASSETS })
  expect(response.status).toBe(status)
  if (status === 200) expect(await response.text()).toBe('/')
})
