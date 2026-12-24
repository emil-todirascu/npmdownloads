export const earliest = '2015-01-10'
export const shift = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10)
export const validDate = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  s >= earliest &&
  Number.isFinite(Date.parse(s)) &&
  shift(s, 0) === s

export const earlier = (a: string, b: string) => (a < b ? a : b)
export const ranges = {
  '7D': 7,
  '1M': 30,
  '3M': 90,
  '6M': 180,
  '1Y': 365,
  '5Y': 1826,
  All: Infinity,
  Custom: 0,
}
export type Range = keyof typeof ranges
export const intervals = ['daily', 'weekly', 'monthly'] as const
export type Interval = (typeof intervals)[number]

export function windowFor(
  range: Range,
  latest: string,
  from: string,
  to: string,
) {
  const end = range === 'Custom' ? earlier(to, latest) : latest
  const days = (Date.parse(end) - Date.parse(earliest)) / 86400000 + 1
  const start =
    range === 'Custom' ? from : shift(end, 1 - Math.min(days, ranges[range]))
  // Include enough preceding days for trailing totals and the moving average.
  const first = earlier(shift(end, -29), shift(start, -6))
  return { start, end, first: first < earliest ? earliest : first }
}

export type Period = {
  start: string
  end: string
  sum: (counts: number[]) => number
}
export function periods(
  { first, start, end }: ReturnType<typeof windowFor>,
  interval: Interval,
  smooth: boolean,
) {
  const result: Period[] = []
  let last = end
  if (interval === 'monthly' && shift(end, 1).slice(-2) !== '01')
    last = shift(end.slice(0, 8) + '01', -1)
  while (last >= start) {
    const date =
      interval === 'monthly'
        ? last.slice(0, 8) + '01'
        : shift(last, interval === 'weekly' ? -6 : 0)
    if (date < start) break
    const moving = smooth && interval === 'daily'
    const a =
      (Date.parse(moving ? shift(date, -6) : date) - Date.parse(first)) /
      86400000
    const b = (Date.parse(last) - Date.parse(first)) / 86400000 + 1
    if (a >= 0)
      result.push({
        start: moving ? shift(date, -6) : date,
        end: last,
        sum: (counts) => total(counts.slice(a, b)) / (moving ? 7 : 1),
      })
    last = shift(date, -1)
  }
  return result.reverse()
}
export const total = (counts: number[]) => counts.reduce((sum, n) => sum + n, 0)
// Percentage change from the first period with downloads to the last one.
export function growth(values: number[]) {
  const base = values.findIndex((v) => v > 0)
  if (base < 0 || base === values.length - 1) return null
  return 100 * (values.at(-1)! / values[base] - 1)
}
