import { expect, test } from 'vitest'
import { earliest, growth, periods, windowFor } from '../../src/dates'

test('weekly totals count 52 complete weeks ending on the last reported day', () => {
  const range = windowFor('1Y', '2024-12-31', '', '')
  const weeks = periods(range, 'weekly', false)
  expect(weeks).toHaveLength(52)
  expect(weeks[0].start).toBe('2024-01-03')
  expect(weeks.at(-1)).toMatchObject({ start: '2024-12-25', end: '2024-12-31' })
  const days = Array(371).fill(1)
  days[370] = 10
  expect(weeks.at(-1)!.sum(days)).toBe(16)
})

test('monthly totals skip partial months and include leap day', () => {
  const range = windowFor('Custom', '2024-04-04', '2024-01-15', '2024-04-10')
  expect(range.end).toBe('2024-04-04')
  expect(
    periods(range, 'monthly', false).map((p) => p.sum(Array(365).fill(1))),
  ).toEqual([29, 31])
})

test('moving averages include the six days preceding the visible range', () => {
  const range = windowFor('7D', '2024-06-07', '', '')
  expect(range.first).toBe('2024-05-09')
  const days = Array.from({ length: 30 }, (_, i) => i)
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

test('growth compares the last period with the first one that has downloads', () => {
  expect(growth([0, 2, 4, 1])).toBe(-50)
  expect(growth([0, 2, 0])).toBe(-100)
  expect(growth([0, 0])).toBeNull()
  expect(growth([0, 5])).toBeNull()
})
