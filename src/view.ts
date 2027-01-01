import { intervals, ranges, validDate, type Range } from './dates.ts'
import { validName } from './npm.ts'

// The home page compares what this site is built with. Keeping it under the
// limit of five leaves room to add a package.
const examples = ['vite', 'tailwindcss', 'svelte', 'uplot']

export function readView(url: URL) {
  const q = url.searchParams
  const path = url.pathname
    .replace(/^\/(compare|embed)\//, '')
    .replace(/\/+$/, '')
  const packages = path
    ? path.split(/,|%2c/i).map((part) => {
        try {
          return decodeURIComponent(part)
        } catch {
          return ''
        }
      })
    : url.pathname === '/'
      ? examples
      : []
  const unique = [...new Set(packages)]
  const names = unique.filter(validName).slice(0, 5)
  const hidden = names.filter((name) => q.getAll('hide').includes(name))
  const from = q.get('from') ?? '',
    to = q.get('to') ?? ''
  let range =
    (Object.keys(ranges) as Range[]).find(
      (r) => r.toLowerCase() === q.get('range'),
    ) ?? '1Y'
  if (range === 'Custom' && (!validDate(from) || !validDate(to) || from > to))
    range = '1Y'
  const interval =
    intervals.find((i) => i === q.get('interval')) ??
    (ranges[range] <= 30 ? 'daily' : 'weekly')
  return {
    home: url.pathname === '/',
    names,
    rejected: names.length !== unique.length,
    hidden: hidden.length === names.length ? [] : hidden,
    range,
    from,
    to,
    interval,
    smooth: interval === 'daily' && q.has('smooth'),
    log: q.get('scale') === 'log',
  }
}

export type View = ReturnType<typeof readView>
export function comparisonPath(names: string[]) {
  return '/compare/' + [...names].sort().join('%2C').replaceAll('@', '%40')
}

export function pathFor(v: View) {
  const q = new URLSearchParams({
    range: v.range.toLowerCase(),
    interval: v.interval,
  })
  if (v.range === 'Custom') {
    q.set('from', v.from)
    q.set('to', v.to)
  }
  if (v.smooth) q.set('smooth', '1')
  if (v.log) q.set('scale', 'log')
  for (const name of v.hidden) q.append('hide', name)
  return '/compare/' + v.names.join(',') + '?' + q
}

export function embedCode(v: View, dark: boolean, origin: string) {
  const url = new URL(pathFor(v).replace('/compare/', '/embed/'), origin)
  url.searchParams.set('theme', dark ? 'dark' : 'light')
  // Package names cannot contain quotes or angle brackets.
  return `<iframe src="${url.href.replaceAll('&', '&amp;')}" title="npm downloads: ${v.names.join(', ')}" width="100%" height="420" style="border: 1px solid #8884; border-radius: 12px" loading="lazy"></iframe>`
}
