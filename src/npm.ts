import { earlier, shift, validDate } from './dates.ts'
type Package = { name: string; description?: string }

function cached<T>(load: (key: string) => Promise<T>, ttl: number) {
  const cache = new Map<string, { expires: number; value: Promise<T> }>()
  return (key: string) => {
    const hit = cache.get(key)
    if (hit && hit.expires > Date.now()) return hit.value
    if (cache.size >= 50) cache.delete(cache.keys().next().value!)
    const value = load(key).catch((error) => {
      if (cache.get(key)?.value === value) cache.delete(key)
      throw error
    })
    cache.set(key, { value, expires: Date.now() + ttl })
    return value
  }
}

const busy = 'npm is busy. Please try again later.'
const retryAfter = new Map<string, number>()

async function request<T>(url: string, retry = true): Promise<T> {
  const { origin } = new URL(url)
  if ((retryAfter.get(origin) ?? 0) > Date.now()) throw new Error(busy)
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (response.status === 404) throw new Error('Package not found.')
    const delay = response.headers.get('Retry-After')
    if (delay && (response.status === 429 || response.status === 503)) {
      const until = /^\d+$/.test(delay)
        ? Date.now() + Number(delay) * 1000
        : Date.parse(delay)
      if (Number.isFinite(until))
        retryAfter.set(origin, Math.max(until, retryAfter.get(origin) ?? 0))
      throw new Error(busy)
    }
    if (response.status === 429) throw new Error(busy)
    if (retry && !delay && [502, 503, 504].includes(response.status)) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      return request<T>(url, false)
    }
    if (!response.ok) throw new Error('Could not load data from npm.')
    return await response.json()
  } catch (error) {
    if (
      error instanceof TypeError ||
      (error instanceof Error && error.name === 'TimeoutError')
    )
      throw new Error('npm is unreachable or busy. Please try again later.', {
        cause: error,
      })
    if (error instanceof SyntaxError)
      throw new Error('npm returned invalid data.', { cause: error })
    throw error
  }
}

export const search = cached(async (query) => {
  const { objects }: { objects: { package: Package }[] } = await request(
    'https://registry.npmjs.org/-/v1/search?' +
      new URLSearchParams({ text: query, size: '6' }),
  )
  return objects.map(({ package: { name, description } }) => ({
    name,
    description,
  }))
}, 5 * 60_000)

export const validName = (name: string) =>
  name.length <= 214 && /^(@[\w~-][\w.~-]*\/)?[\w~-][\w.~-]*$/.test(name)

// History survives reloads until npm reports a new day.
let store: Promise<Cache | undefined> | undefined
async function openStore(day: string) {
  const prefix = 'npm-history-'
  try {
    for (const key of await caches.keys())
      if (key.startsWith(prefix) && key !== prefix + day)
        await caches.delete(key)
    return await caches.open(prefix + day)
  } catch {
    // Browsers only offer this storage on secure pages and can deny access.
  }
}

export async function latestDay(): Promise<string> {
  const response = await request<{ end: unknown } | null>(
    'https://api.npmjs.org/downloads/point/last-day',
  )
  const end = response?.end
  if (!validDate(end) || end > new Date().toISOString().slice(0, 10))
    throw new Error('npm returned an invalid reporting date.')
  store = openStore(end)
  return end
}

async function chunk(
  name: string,
  first: string,
  last: string,
): Promise<number[]> {
  const url = `https://api.npmjs.org/downloads/range/${first}:${last}/${name}`
  const cache = await store
  const saved = await cache?.match(url).catch(() => undefined)
  if (saved) return saved.json()
  const response = await request<{
    downloads: { day: string; downloads: number }[]
  } | null>(url)
  const downloads = response?.downloads
  const start = Date.parse(first)
  if (
    !Array.isArray(downloads) ||
    downloads.length !== (Date.parse(last) - start) / 86400000 + 1 ||
    downloads.some(
      (entry, i) =>
        Date.parse(entry?.day) !== start + 86400000 * i ||
        !Number.isSafeInteger(entry.downloads) ||
        entry.downloads < 0,
    )
  )
    throw new Error('npm returned incomplete history.')
  const counts = downloads.map((entry) => entry.downloads)
  // Saving is optional, for example when the storage is full.
  void cache?.put(url, Response.json(counts)).catch(() => undefined)
  return counts
}

type Block = {
  name: string
  first: string
  last: string
  counts: Promise<number[]>
  expires: number
}
const blocks: Block[] = []
const active = new Set<Promise<number[]>>()

export async function historyFor(
  name: string,
  start: string,
  end: string,
  signal?: AbortSignal,
) {
  const counts: number[] = []
  for (let day = start; day <= end;) {
    signal?.throwIfAborted()
    const available = blocks.filter(
      (b) => b.name === name && b.expires > Date.now() && b.last >= day,
    )
    let block = available.find((b) => b.first <= day)
    if (!block) {
      if (active.size >= 2) {
        // A failed request belongs to its own package. Recheck the cache when a slot opens.
        await Promise.race(active).catch(() => undefined)
        continue
      }
      // Only fetch the gap before the next cached block, within npm's 18-month limit.
      const last = available.reduce(
        (limit, b) => earlier(limit, shift(b.first, -1)),
        earlier(shift(day, 499), end),
      )
      const pending = chunk(name, day, last)
      active.add(pending)
      block = {
        name,
        first: day,
        last,
        counts: pending,
        expires: Date.now() + 3600000,
      }
      blocks.push(block)
      if (blocks.length > 64)
        blocks.splice(
          blocks.findIndex((b) => !active.has(b.counts)),
          1,
        )
      try {
        await pending
      } catch (error) {
        blocks.splice(blocks.indexOf(block), 1)
        throw error
      } finally {
        active.delete(pending)
      }
    }
    const values = await block.counts
    signal?.throwIfAborted()
    const offset = (Date.parse(day) - Date.parse(block.first)) / 86400000
    const length = (Date.parse(end) - Date.parse(day)) / 86400000 + 1
    counts.push(...values.slice(offset, offset + length))
    day = shift(block.last, 1)
  }
  return counts
}

export const metadata = cached(async (name) => {
  const { version, repository } = await request<{
    version: string
    repository?: string | { url: string }
  }>('https://registry.npmjs.org/' + encodeURIComponent(name) + '/latest')
  const repo = String(
    typeof repository === 'string' ? repository : repository?.url,
  ).match(/github\.com[/:]([\w.-]+\/[\w.-]+)/i)
  return {
    version,
    github: repo && 'https://github.com/' + repo[1].replace(/\.git$/, ''),
  }
}, 3600000)
