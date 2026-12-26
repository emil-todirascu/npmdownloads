import { expect, test } from 'vitest'
import { earliest, periods, windowFor, yearChange } from '../../src/dates'

test('weekly totals count 52 complete weeks ending on the last reported day', () => {
  const range = windowFor('1Y', '2024-12-31', '', '')
  const weeks = periods(range, 'weekly', false)
  expect(weeks).toHaveLength(52)
  expect(weeks[0].start).toBe('2024-01-03')
  expect(weeks.at(-1)).toMatchObject({ start: '2024-12-25', end: '2024-12-31' })
  const days = Array(395).fill(1)
  days[394] = 10
  expect(weeks.at(-1)!.sum(days)).toBe(16)
})

test('monthly totals skip partial months and include leap day', () => {
  const range = windowFor('Custom', '2024-04-04', '2024-01-15', '2024-04-10')
  expect(range.end).toBe('2024-04-04')
  expect(
    periods(range, 'monthly', false).map((p) => p.sum(Array(395).fill(1))),
  ).toEqual([29, 31])
})

test('moving averages include the six days preceding the visible range', () => {
  const range = windowFor('7D', '2024-06-07', '', '')
  expect(range.first).toBe('2023-05-10')
  const days = Array.from({ length: 395 }, (_, i) => i - 365)
  const points = periods(range, 'daily', true)
  expect(points).toHaveLength(7)
  expect(points[0].sum(days)).toBe(20)
  expect(points[6].sum(days)).toBe(26)
  expect(periods(range, 'daily', false)[0].sum(days)).toBe(23)
})

test('all-time history never extrapolates before npm started reporting', () => {
  const range = windowFor('All', '2015-01-16', '', '')
  expect(range.first).toBe(earliest)
  expect(periods(range, 'daily', true)).toHaveLength(1)
  expect(periods(range, 'monthly', false)).toEqual([])
})

test('yearly change compares the last 30 days with the same days a year earlier', () => {
  const days = [
    ...Array(30).fill(2),
    ...Array(335).fill(9),
    ...Array(30).fill(3),
  ]
  expect(yearChange(days)).toBe(50)
  expect(yearChange(days.slice(1))).toBeNull()
  expect(yearChange([...Array(365).fill(0), ...Array(30).fill(3)])).toBeNull()
})
