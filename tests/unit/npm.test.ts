import { afterEach, expect, test, vi } from 'vitest'
import { historyFor, search, latestDay } from '../../src/npm'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('autocomplete shares pending requests and refreshes after five minutes', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const fetch = vi.fn(async () =>
    Response.json({ objects: [{ package: { name: 'vite' } }] }),
  )
  vi.stubGlobal('fetch', fetch)
  const pending = search('vit')
  expect(search('vit')).toBe(pending)
  expect(await pending).toEqual([{ name: 'vite' }])
  await search('vit')
  expect(fetch).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(300000)
  await search('vit')
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('large ranges split at 500 days with no gap or overlap', async () => {
  const fetch = vi.fn(rangeResponse)
  vi.stubGlobal('fetch', fetch)
  expect(
    await historyFor('@types/node', '2024-01-01', '2025-05-15'),
  ).toHaveLength(501)
  expect(fetch.mock.calls.map(([url]) => url.split('/range/')[1])).toEqual([
    '2024-01-01:2025-05-14/@types/node',
    '2025-05-15:2025-05-15/@types/node',
  ])
})

test('an incomplete history can be retried immediately', async () => {
  const day = '2024-02-29'
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ downloads: [] }))
    .mockResolvedValueOnce(
      Response.json({ downloads: [{ day, downloads: 12 }] }),
    )
  vi.stubGlobal('fetch', fetch)
  await expect(historyFor('vite', day, day)).rejects.toThrow('incomplete')
  expect(await historyFor('vite', day, day)).toEqual([12])
})

function rangeResponse(url: string) {
  const [start, end] = new URL(url).pathname
    .split('/')[3]
    .split(':')
    .map(Date.parse)
  return Response.json({
    downloads: Array.from({ length: (end - start) / 86400000 + 1 }, (_, i) => ({
      day: new Date(start + i * 86400000).toISOString().slice(0, 10),
      downloads: 1,
    })),
  })
}

test('overlapping histories fetch only missing days and preserve order', async () => {
  const fetch = vi.fn((url: string) => {
    const [first, last] = url
      .split('/')[5]
      .split(':')
      .map((s) => Number(s.slice(-2)))
    return Response.json({
      downloads: Array.from({ length: last - first + 1 }, (_, i) => ({
        day: '2024-01-' + String(first + i).padStart(2, '0'),
        downloads: first + i,
      })),
    })
  })
  vi.stubGlobal('fetch', fetch)
  await historyFor('react', '2024-01-03', '2024-01-05')
  expect(await historyFor('react', '2024-01-01', '2024-01-07')).toEqual([
    1, 2, 3, 4, 5, 6, 7,
  ])
  expect(await historyFor('react', '2024-01-02', '2024-01-06')).toEqual([
    2, 3, 4, 5, 6,
  ])
  expect(fetch.mock.calls.map(([url]) => url.split('/')[5])).toEqual([
    '2024-01-03:2024-01-05',
    '2024-01-01:2024-01-02',
    '2024-01-06:2024-01-07',
  ])
})

test('cancelling a long range preserves a shared pending request and stops subsequent chunks', async () => {
  const fetch = vi.fn(rangeResponse)
  vi.stubGlobal('fetch', fetch)
  const controller = new AbortController()
  const long = historyFor(
    'shared',
    '2020-01-01',
    '2024-01-01',
    controller.signal,
  )
  const short = historyFor('shared', '2020-01-02', '2020-01-03')
  controller.abort()
  await expect(long).rejects.toMatchObject({ name: 'AbortError' })
  expect(await short).toEqual([1, 1])
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('only two history requests run at once and cancelled queued work is skipped', async () => {
  let peak = 0,
    active = 0
  const fetch = vi.fn(async (url: string) => {
    peak = Math.max(peak, ++active)
    await Promise.resolve()
    active--
    return rangeResponse(url)
  })
  vi.stubGlobal('fetch', fetch)
  const controller = new AbortController()
  const pending = ['a', 'b', 'c', 'd'].map((name) =>
    historyFor(name, '2024-01-01', '2024-01-03'),
  )
  const cancelled = historyFor(
    'cancel',
    '2024-01-01',
    '2024-01-03',
    controller.signal,
  )
  controller.abort()
  await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
  await Promise.all(pending)
  expect(peak).toBe(2)
  expect(fetch).toHaveBeenCalledTimes(4)
})

test.each([{}, null, { end: '2023-02-29' }, { end: '9999-12-31' }])(
  'rejects invalid reporting dates: %j',
  async (body) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(body)),
    )
    await expect(latestDay()).rejects.toThrow('reporting date')
  },
)

test('transient gateway failure retries once after a pause', async () => {
  vi.useFakeTimers()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ end: '2024-02-29' }))
  vi.stubGlobal('fetch', fetch)
  const date = latestDay()
  await vi.advanceTimersByTimeAsync(999)
  expect(fetch).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(await date).toBe('2024-02-29')
  expect(fetch).toHaveBeenCalledTimes(2)
})

test.each([
  new TypeError('Failed to fetch'),
  new DOMException('timeout', 'TimeoutError'),
])(
  'network errors get a useful message without hammering npm',
  async (error) => {
    const fetch = vi.fn().mockRejectedValue(error)
    vi.stubGlobal('fetch', fetch)
    await expect(latestDay()).rejects.toThrow('unreachable or busy')
    expect(fetch).toHaveBeenCalledTimes(1)
  },
)

test('respects Retry-After for the downloads API without blocking registry search', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2025-01-01'))
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { 'Retry-After': '60' } }),
    )
    .mockResolvedValueOnce(Response.json({ objects: [] }))
    .mockResolvedValueOnce(Response.json({ end: '2024-12-31' }))
  vi.stubGlobal('fetch', fetch)
  await expect(latestDay()).rejects.toThrow('busy')
  await expect(historyFor('busy', '2024-02-01', '2024-02-01')).rejects.toThrow(
    'busy',
  )
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(await search('cooldown')).toEqual([])
  vi.advanceTimersByTime(60000)
  expect(await latestDay()).toBe('2024-12-31')
})
