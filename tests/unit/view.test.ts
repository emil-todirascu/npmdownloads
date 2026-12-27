import { expect, test } from 'vitest'
import { embedCode, pathFor, readView } from '../../src/view'
const read = (path: string) => readView(new URL(path, 'https://example.org'))

test('shared URLs preserve scoped packages, visibility, smoothing and scale', () => {
  const view = read(
    '/compare/vite,@types/node?range=custom&from=2024-01-01&to=2024-02-29&interval=daily&smooth=1&scale=log&hide=%40types%2Fnode',
  )
  expect(view.hidden).toEqual(['@types/node'])
  expect(view).toMatchObject({ log: true })
  expect(read(pathFor(view))).toEqual(view)
})

test('invalid packages and duplicates do not count toward the five-package limit', () => {
  expect(read('/compare/a,a,../bad,b,c,d,e,f').names).toEqual([
    'a',
    'b',
    'c',
    'd',
    'e',
  ])
})

test('invalid dates, unsupported intervals and hiding every package fall back safely', () => {
  expect(
    read(
      '/compare/vite?range=custom&from=2024-02-31&to=2024-03-31&interval=hourly&hide=vite&smooth=1',
    ),
  ).toMatchObject({
    interval: 'weekly',
    range: '1Y',
    hidden: [],
    smooth: false,
  })
})

test.each([
  ['/compare/react%2Cvue', ['react', 'vue']],
  ['/compare/%40types%2Fnode', ['@types/node']],
  ['/compare/react/', ['react']],
  ['/compare/react,vue/', ['react', 'vue']],
  ['/compare/react%2c%40types%2fnode/', ['react', '@types/node']],
])('decodes shared link %s', (path, names) => {
  expect(read(path)).toMatchObject({ names, rejected: false })
})

test('malformed package links preserve valid names and never silently substitute the examples', () => {
  expect(read('/compare/%ZZ,react')).toMatchObject({
    names: ['react'],
    rejected: true,
  })
  expect(read('/compare/%ZZ')).toMatchObject({ names: [], rejected: true })
  expect(read('/compare/?range=1y')).toMatchObject({
    names: [],
    rejected: false,
  })
  expect(read('/')).toMatchObject({
    names: ['vite', 'tailwindcss', 'svelte', 'uplot'],
    rejected: false,
  })
})

test('embed code points at the same comparison and escapes its address', () => {
  const view = read('/compare/vite,@types/node?range=5y&scale=log')
  const code = embedCode(view, true, 'https://example.org')
  const src = code.match(/src="([^"]+)"/)![1]
  expect(src).not.toMatch(/&(?!amp;)/)
  const url = src.replaceAll('&amp;', '&')
  expect(url).toMatch(/^https:\/\/example\.org\/embed\/.*theme=dark$/)
  expect(read(url)).toEqual(view)
})
