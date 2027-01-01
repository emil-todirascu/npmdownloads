import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.beforeEach(async ({ page }) => {
  await page.route('https://registry.npmjs.org/**', (route) => {
    const url = new URL(route.request().url())
    return route.fulfill({
      json:
        url.pathname === '/-/v1/search'
          ? {
              objects: [
                { package: { name: '@types/node', description: 'Node types' } },
              ],
            }
          : {
              version: '1.2.3',
              repository: { url: 'git+https://github.com/vitejs/vite.git' },
            },
    })
  })
  await page.route('https://api.npmjs.org/downloads/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/downloads/point/last-day')
      return route.fulfill({ json: { end: '2024-12-31' } })
    const [start, end] = path.split('/')[3].split(':').map(Date.parse)
    const downloads = Array.from(
      { length: 1 + (end - start) / 86400000 },
      (_, i) => {
        const day = new Date(start + i * 86400000).toISOString().slice(0, 10)
        return {
          day,
          downloads: path.endsWith('/large')
            ? 16800000
            : path.endsWith('/vite')
              ? day >= '2024-12-25'
                ? 20
                : 10
              : 5,
        }
      },
    )
    return route.fulfill({ json: { downloads } })
  })
})

test('search by keyboard, compare totals and inspect weekly downloads', async ({
  page,
}) => {
  await page.goto('/compare/vite')
  const vite = page.getByRole('row', { name: /vite/ })
  await expect(vite.getByRole('cell')).toHaveText([
    '140',
    '370',
    '3.72K',
    '+23.3%',
    '1.2.3 ↗',
  ])
  await page.keyboard.press('/')
  await page.keyboard.type('@types/no')
  await expect(page.getByRole('option', { name: /@types\/node/ })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(
    page
      .getByRole('row', { name: /@types\/node/ })
      .getByRole('cell')
      .first(),
  ).toHaveText('35')
  const slider = page.getByRole('slider')
  await expect(slider).toHaveAttribute('aria-valuetext', /vite 140/)
  await slider.press('ArrowLeft')
  await expect(slider).toHaveAttribute('aria-valuetext', /vite 70/)
  await expect(
    page.getByRole('button', { name: 'Show vite on chart' }),
  ).toHaveText(/vite\s*70/)
  await page.getByRole('button', { name: 'Remove @types/node' }).click()
  await expect(page.getByRole('row', { name: /@types\/node/ })).toHaveCount(0)
})

test('packages keep their color when another is removed', async ({ page }) => {
  await page.goto('/compare/vite,rollup,react')
  const dot = page.getByRole('row', { name: /react/ }).locator('th span')
  const color = await dot.evaluate((el) => getComputedStyle(el).backgroundColor)
  await page.getByRole('button', { name: 'Remove vite' }).click()
  await expect(page.getByRole('rowheader')).toHaveText(['rollup', 'react'])
  await expect(dot).toHaveCSS('background-color', color)
})

test('clearing the examples survives a reload and leaves room for a new search', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Clear all' }).click()
  const empty = page.getByText('Search for a package to get started.')
  await expect(empty).toBeVisible()
  await page.reload()
  await expect(empty).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  const input = page.getByLabel('Search npm packages')
  await input.fill('react')
  await input.press('Enter')
  await expect(page.getByRole('rowheader')).toHaveText('react')
  await expect(empty).toHaveCount(0)
})

test('copied link and browser history restore the comparison', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/compare/vite,@types/node')
  await page.getByRole('button', { name: '7D' }).click()
  await page.getByRole('button', { name: '7-day avg' }).click()
  const toggle = page.getByRole('button', { name: 'Show vite on chart' })
  await toggle.click()
  await page.getByRole('button', { name: 'Share' }).click()
  await page.getByRole('button', { name: 'Copy link' }).click()
  await expect(page.getByRole('button', { name: 'Copied!' })).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  expect(link).toBe(page.url())
  await page.goBack()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await page.goto(link)
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('button', { name: '7-day avg' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('slider')).toHaveAttribute('max', '6')
})

test('tab title follows the comparison, and theme color follows the theme', async ({
  page,
}) => {
  await page.goto('/')
  const canonical = page.locator('link[rel=canonical]')
  const description = page.locator('meta[name=description]')
  const homeDescription = await description.getAttribute('content')
  const home = 'npm downloads – Compare npm package downloads'
  await expect(page).toHaveTitle(home)
  const input = page.getByLabel('Search npm packages')
  await expect(page.getByRole('rowheader')).toHaveText([
    'vite',
    'tailwindcss',
    'svelte',
    'uplot',
  ])
  await input.fill('react')
  await input.press('Enter')
  await expect(page).toHaveTitle(
    'vite vs tailwindcss vs svelte vs uplot vs react – npm downloads',
  )
  await expect(canonical).toHaveAttribute(
    'href',
    'https://npmdownloads.com/compare/react%2Csvelte%2Ctailwindcss%2Cuplot%2Cvite',
  )
  await expect(description).toHaveAttribute('content', /vs react/)
  await page.goBack()
  await expect(canonical).toHaveAttribute('href', 'https://npmdownloads.com/')
  await expect(description).toHaveAttribute('content', homeDescription!)
  await expect(page).toHaveTitle(home)
  const themeColor = page.locator('meta[name=theme-color]')
  await expect(themeColor).toHaveAttribute('content', '#fafafa')
  await page.getByRole('button', { name: 'Dark mode' }).click()
  await expect(themeColor).toHaveAttribute('content', '#0a0a0a')
})

test('copied embed code shows an interactive chart that fits its frame', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/compare/vite,@types/node?range=7d&scale=log')
  await page.getByRole('button', { name: 'Dark mode' }).click()
  await page.getByRole('button', { name: 'Share' }).click()
  await page.getByRole('button', { name: 'Copy embed code' }).click()
  await expect(page.getByRole('button', { name: 'Copied!' })).toBeVisible()
  const code = await page.evaluate(() => navigator.clipboard.readText())
  await page.evaluate(() => localStorage.setItem('theme', 'light'))
  await page.setContent(code)
  const frame = page.frameLocator('iframe')
  const slider = frame.getByRole('slider')
  await expect(slider).toHaveAttribute('max', '6')
  await expect(frame.locator('html')).toHaveCSS(
    'background-color',
    'rgb(10, 10, 10)',
  )
  expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('light')
  await expect(frame.getByRole('heading')).toHaveText(
    'Daily downloads · log scale',
  )
  await expect(frame.getByRole('table')).toHaveCount(0)
  await expect(frame.getByRole('combobox')).toHaveCount(0)
  await expect(
    frame.getByRole('link', { name: 'npm downloads' }),
  ).toHaveAttribute(
    'href',
    '/compare/vite,@types/node?range=7d&interval=daily&scale=log',
  )
  for (const width of [900, 300]) {
    await page.locator('iframe').evaluate((el, w) => {
      el.style.width = w + 'px'
    }, width)
    await expect
      .poll(() =>
        frame
          .locator('html')
          .evaluate((el) => [
            el.scrollWidth <= el.clientWidth,
            el.scrollHeight <= el.clientHeight,
            el.querySelector('canvas')!.clientHeight > 200,
          ]),
      )
      .toEqual([true, true, true])
  }
  await frame.locator('.u-over').click({ position: { x: 2, y: 50 } })
  await expect(slider).toHaveValue('0')
})

test('a failed package can be retried while the other chart stays usable', async ({
  page,
}) => {
  await page.route(
    '**/downloads/range/**/rollup',
    (route) => route.fulfill({ status: 429 }),
    { times: 1 },
  )
  await page.goto('/compare/vite,rollup')
  await expect(page.getByRole('alert')).toContainText('npm is busy')
  await expect(page.locator('canvas')).toBeVisible()
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('row', { name: /rollup/ })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('export downloads a 1600 × 900 PNG', async ({ page }) => {
  await page.goto('/compare/vite,rollup')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Share' }).click()
  await page.getByRole('button', { name: 'Save as PNG' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('npm-downloads-2024-12-31.png')
  const png = await readFile(await file.path())
  expect(png.toString('hex', 0, 8)).toBe('89504e470d0a1a0a')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1600, 900])
})

test('metric explanations appear on hover and keyboard focus', async ({
  page,
}) => {
  await page.goto('/compare/vite?range=7d&smooth=1')
  const tip = page.getByRole('tooltip')
  await expect(tip).toHaveCount(0)
  await page.getByRole('button', { name: 'About 30 days' }).hover()
  await expect(tip).toContainText('30 days ending 2024-12-31')
  await page.mouse.move(0, 0)
  await expect(tip).toHaveCount(0)
  await page.getByRole('button', { name: 'About Period total' }).focus()
  await page.keyboard.press('Tab')
  await expect(tip).toContainText('a year earlier')
  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
})

test.describe('mobile', () => {
  test.use({
    viewport: { width: 320, height: 800 },
    hasTouch: true,
    colorScheme: 'dark',
  })
  test('tap a header for the selected dates and tap outside to dismiss', async ({
    page,
  }) => {
    await page.goto('/compare/vite?range=7d')
    const tip = page.getByRole('tooltip')
    await page.getByRole('button', { name: 'About Period total' }).tap()
    await expect(tip).toContainText('2024-12-25 through 2024-12-31 (UTC)')
    await expect(tip).toBeInViewport({ ratio: 1 })
    await page.locator('h2').tap()
    await expect(tip).toHaveCount(0)
  })

  test('theme overrides the phone preference and persists after reload', async ({
    page,
  }) => {
    await page.goto('/compare/vite')
    const toggle = page.getByRole('button', { name: 'Dark mode' })
    const root = page.locator('html')
    const light = 'rgb(250, 250, 250)'
    const dark = 'rgb(10, 10, 10)'
    await expect(root).toHaveCSS('background-color', dark)
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(root).toHaveCSS('background-color', light)
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await toggle.tap()
    await expect(root).toHaveCSS('background-color', light)
    await page.reload()
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await expect(root).toHaveCSS('background-color', light)
    await page.emulateMedia({ colorScheme: 'light' })
    await toggle.press('Space')
    await expect(root).toHaveCSS('background-color', dark)
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  })

  test('fits a narrow screen and supports touch inspection', async ({
    page,
  }) => {
    await page.goto('/compare/vite,rollup,@types/node')
    await page.getByRole('combobox', { name: 'Date range' }).selectOption('7D')
    const slider = page.getByRole('slider')
    await expect(slider).toHaveAttribute('max', '6')
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320)
    await page.locator('.u-over').tap()
    await expect(slider).toHaveValue('3')
  })

  test('the Zoom button turns a touch drag into a range selection', async ({
    page,
  }) => {
    await page.goto('/compare/vite?range=1m&interval=daily')
    await page.getByRole('button', { name: 'Zoom', exact: true }).tap()
    const box = (await page.locator('.u-over').boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: string, x?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type: type as 'touchStart',
        touchPoints: x == null ? [] : [{ x: box.x + x, y: box.y + 100 }],
      })
    await touch('touchStart', 1)
    await touch('touchMove', box.width / 4)
    await touch('touchMove', box.width / 2)
    await touch('touchEnd')
    await expect(page).toHaveURL(/range=custom.*from=2024-12-02/)
    await expect(
      page.getByRole('button', { name: 'Zoom', exact: true }),
    ).toHaveAttribute('aria-pressed', 'false')
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320)
    await page.getByRole('button', { name: 'Reset zoom' }).tap()
    await expect(page).toHaveURL(/range=1m/)
  })
})

test('dragging zooms to the selected periods and resets to the original range', async ({
  page,
}) => {
  await page.goto('/compare/vite')
  const slider = page.getByRole('slider')
  await expect(slider).toHaveAttribute('max', '51')
  const drag = async (from: number, to: number) => {
    const box = (await page.locator('.u-over').boundingBox())!
    await page.mouse.move(box.x + box.width * from, box.y + 100)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * to, box.y + 120, { steps: 4 })
    await page.mouse.up()
  }
  await drag(0.75, 0.5)
  await expect(slider).toHaveAttribute('max', /^1[23]$/)
  await expect(page).toHaveURL(/range=custom&interval=weekly/)
  await drag(0.4, 0.6)
  await expect(page).toHaveURL(/range=custom&interval=daily/)
  await page.goBack()
  await expect(page).toHaveURL(/range=custom&interval=weekly/)
  await expect(page.getByRole('button', { name: 'Reset zoom' })).toBeVisible()
  await drag(0.4, 0.6)
  await expect(page).toHaveURL(/range=custom&interval=daily/)
  await page.getByRole('button', { name: 'Reset zoom' }).click()
  await expect(page).toHaveURL(/range=1y&interval=weekly/)
  await expect(slider).toHaveAttribute('max', '51')
  await expect(page.getByRole('button', { name: 'Reset zoom' })).toHaveCount(0)
  await page.goBack()
  await expect(page).toHaveURL(/range=custom&interval=daily/)
})

test('exports keep the chart as it was when they started', async ({ page }) => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/assets/export-*.js', async (route) => {
    await gate
    await route.continue()
  })
  await page.goto('/compare/vite,rollup?scale=log')
  const share = page.getByRole('button', { name: 'Share' })
  const downloads: string[] = []
  page.on('download', async (file) => {
    const path = await file.path()
    downloads.push(
      file.suggestedFilename().endsWith('.csv')
        ? (await readFile(path, 'utf8')).split('\n')[0]
        : 'png',
    )
  })
  await share.click()
  await page.getByRole('button', { name: 'Save as PNG' }).click()
  await page.keyboard.press('Escape')
  await page.getByLabel('Log scale').uncheck()
  release()
  await expect.poll(() => downloads).toEqual(['png'])

  // Reload so the export code has to load again.
  await page.unroute('**/assets/export-*.js')
  const second = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/assets/export-*.js', async (route) => {
    await second
    await route.continue()
  })
  await page.reload()
  await share.click()
  await page.getByRole('button', { name: 'Download CSV' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Show rollup on chart' }).click()
  release()
  await expect.poll(() => downloads).toEqual(['png', 'start,end,vite,rollup'])
})

test('keyboard focus returns to Share after an export', async ({ page }) => {
  await page.goto('/compare/vite')
  const share = page.getByRole('button', { name: 'Share' })
  await share.press('Enter')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save as PNG' }).press('Enter')
  await download
  await expect(page.getByRole('group', { name: 'Share options' })).toBeHidden()
  await expect(share).toBeFocused()
})

for (const [path, colorScheme, color] of [
  ['/compare/vite', 'dark', 'rgb(10, 10, 10)'],
  ['/embed/vite?theme=dark', 'light', 'rgb(10, 10, 10)'],
  ['/embed/vite?theme=light', 'dark', 'rgb(250, 250, 250)'],
] as const)
  test(`${path} has its theme before the app loads in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme })
    await page.route('**/assets/index-*.js', (route) => route.abort())
    await page.goto(path)
    await expect(page.locator('html')).toHaveCSS('background-color', color)
  })

test('CSV export contains the plotted periods and packages', async ({
  page,
}) => {
  await page.goto('/compare/vite,@types/node,rollup?range=7d&hide=rollup')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Share' }).click()
  await page.getByRole('button', { name: 'Download CSV' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('npm-downloads-2024-12-31.csv')
  const lines = (await readFile(await file.path(), 'utf8')).split('\n')
  expect(lines.slice(0, 2)).toEqual([
    'start,end,vite,@types/node',
    '2024-12-25,2024-12-25,20,5',
  ])
  expect(lines).toHaveLength(9)
})

test('five full histories render and switching views reuses the data', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.goto(
    '/compare/vite,rollup,svelte,webpack,@types/node?range=all&interval=daily',
  )
  const slider = page.getByRole('slider')
  const days = (Date.parse('2024-12-31') - Date.parse('2015-01-10')) / 86400000
  await expect(slider).toHaveAttribute('max', String(days))
  await expect(page.getByRole('rowheader')).toHaveCount(5)
  const historyRequests = () =>
    requests.filter((url) => url.includes('/downloads/range/')).length
  const count = historyRequests()
  expect(count).toBeGreaterThan(5)
  await page.getByRole('button', { name: 'Monthly' }).click()
  await expect(slider).toHaveAttribute('max', '118')
  expect(historyRequests()).toBe(count)
  expect(requests.some((url) => url.includes('/assets/export-'))).toBe(false)
})

test('a reload reuses saved history until npm reports a new day', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/downloads/range/'))
      requests.push(request.url())
  })
  const total = page.getByRole('row', { name: /vite/ }).getByRole('cell')
  await page.goto('/compare/vite')
  await expect(total.first()).toHaveText('140')
  expect(requests).toHaveLength(1)
  await page.reload()
  await expect(total.first()).toHaveText('140')
  expect(requests).toHaveLength(1)
  await page.route('**/downloads/point/last-day', (route) =>
    route.fulfill({ json: { end: '2025-01-01' } }),
  )
  await page.reload()
  await expect(total.first()).toHaveText('140')
  expect(requests).toHaveLength(2)
  expect(await page.evaluate(() => caches.keys())).toEqual([
    'npm-history-2025-01-01',
  ])
})

test('encoded comparison paths load all packages including scoped names', async ({
  page,
}) => {
  await page.goto('/compare/react%2C%40types%2Fnode/')
  await expect(page.getByRole('rowheader')).toHaveText(['react', '@types/node'])
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('invalid links explain missing packages and recover through search', async ({
  page,
}) => {
  await page.goto('/compare/invalid%20name')
  await expect(page.getByRole('alert')).toContainText('No valid packages')
  await expect(page.getByRole('button', { name: 'Share' })).toBeDisabled()
  const input = page.getByLabel('Search npm packages')
  await input.fill('react')
  await input.press('Enter')
  await expect(page.getByRole('rowheader')).toHaveText('react')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test.describe('custom dates', () => {
  test.use({ locale: 'en-GB' })
  test('picker changes apply while the date field stays focused', async ({
    page,
  }) => {
    await page.goto('/compare/vite?range=custom&from=2024-01-15&to=2024-12-31')
    const from = page.getByLabel('From', { exact: true })
    await from.fill('2024-03-01')
    await expect(from).toBeFocused()
    await expect(page).toHaveURL(/from=2024-03-01/)
  })

  test('keyboard edits commit once on Enter or blur and revert invalid dates', async ({
    page,
  }) => {
    await page.goto('/compare/vite?range=custom&from=2024-01-15&to=2024-12-31')
    const from = page.getByLabel('From', { exact: true })
    const to = page.getByLabel('To', { exact: true })
    await from.focus()
    const original = page.url()
    const entries = await page.evaluate(() => history.length)
    await page.keyboard.type('03102023')
    expect(page.url()).toBe(original)
    await from.press('Enter')
    await expect(from).toHaveValue('2023-10-03')
    await expect(page).toHaveURL(/from=2023-10-03/)
    expect(await page.evaluate(() => history.length)).toBe(entries + 1)
    await to.focus()
    await page.keyboard.type('12052024')
    await to.blur()
    await expect(page).toHaveURL(/to=2024-05-12/)
    await from.focus()
    await from.fill('2024-08-01')
    await from.blur()
    await expect(from).toHaveValue('2023-10-03')
  })
})

test.describe('chart labels', () => {
  test.beforeEach(async ({ page }) => {
    // Capture what uPlot and the PNG renderer actually draw, including offscreen canvases.
    await page.addInitScript(() => {
      const draw = CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText = function (
        text,
        x,
        y,
        ...args
      ) {
        if (!this.canvas.isConnected && text === 'Dec 31')
          document.documentElement.dataset.tickFits = String(
            x + this.measureText(text).actualBoundingBoxRight <=
              this.canvas.width,
          )
        if (this.canvas.width === 1600 && text.includes(' · values for '))
          document.documentElement.dataset.exportRange = text
        this.canvas.dataset['tick' + Math.round(x) + '_' + Math.round(y)] = text
        draw.call(this, text, x, y, ...args)
      }
    })
  })

  for (const range of ['7d', '6m']) {
    test(
      range + ' ticks have distinct labels at desktop width',
      async ({ page }) => {
        await page.goto('/compare/vite?range=' + range)
        const ticks = await page
          .locator('canvas')
          .evaluate((canvas) =>
            Object.values(canvas.dataset).filter((text) =>
              /^[A-Z]/.test(text!),
            ),
          )
        expect(ticks.length).toBeGreaterThan(2)
        expect(new Set(ticks).size).toBe(ticks.length)
      },
    )
  }
  test('fractional millions remain accurate', async ({ page }) => {
    await page.goto('/compare/large?range=7d')
    const labels = await page
      .locator('canvas')
      .evaluate((canvas) => Object.values(canvas.dataset))
    expect(labels).toContain('12.5M')
  })
  test('a log scale labels each magnitude and tolerates days without downloads', async ({
    page,
  }) => {
    await page.route('**/downloads/range/**/quiet', async (route) => {
      const [start, end] = new URL(route.request().url()).pathname
        .split('/')[3]
        .split(':')
        .map(Date.parse)
      await route.fulfill({
        json: {
          downloads: Array.from(
            { length: 1 + (end - start) / 86400000 },
            (_, i) => ({
              day: new Date(start + i * 86400000).toISOString().slice(0, 10),
              downloads: i % 2 ? 40 : 0,
            }),
          ),
        },
      })
    })
    await page.goto('/compare/large,quiet?range=7d')
    await page.getByLabel('Log scale').check()
    await expect(page).toHaveURL(/scale=log/)
    await expect
      .poll(() =>
        page
          .locator('canvas')
          .evaluate((canvas) => Object.values(canvas.dataset)),
      )
      .toEqual(expect.arrayContaining(['100', '10K', '1M']))
  })
  test('monthly points line up with the label of their own month', async ({
    page,
  }) => {
    await page.goto('/compare/vite?range=1y&interval=monthly')
    const canvas = page.locator('canvas')
    const x = await canvas.evaluate((el) =>
      Number(
        Object.entries((el as HTMLElement).dataset)
          .find(([, text]) => text === 'Mar 2024')![0]
          .match(/\d+/)![0],
      ),
    )
    await canvas.hover({ position: { x, y: 100 }, force: true })
    await expect(page.getByText('Mar 1 – 31, 2024')).toBeVisible()
    const point = (await page.locator('.u-cursor-pt').first().boundingBox())!
    const box = (await canvas.boundingBox())!
    expect(Math.abs(point.x + point.width / 2 - box.x - x)).toBeLessThan(2)
    const room = await canvas.evaluate((el) => {
      const { width, dataset } = el as HTMLCanvasElement
      const months = Object.keys(dataset).filter((key) =>
        /^[A-Z]/.test(dataset[key]!),
      )
      return width - Math.max(...months.map((key) => +key.match(/\d+/)![0]))
    })
    expect(room).toBeGreaterThanOrEqual(30)
  })
  test('smoothed PNG range excludes the six warm-up days', async ({ page }) => {
    await page.goto('/compare/vite?range=7d&smooth=1')
    await page.getByRole('button', { name: 'Share' }).click()
    await page.getByRole('button', { name: 'Save as PNG' }).click()
    await expect(page.locator('html')).toHaveAttribute(
      'data-export-range',
      'Dec 25 – 31, 2024 · values for Dec 25 – 31, 2024',
    )
    await expect(page.locator('html')).toHaveAttribute('data-tick-fits', 'true')
  })
})

test('blocked storage still allows startup and theme switching', async ({
  page,
}) => {
  await page.addInitScript(() => {
    for (const storage of ['localStorage', 'caches'])
      Object.defineProperty(window, storage, {
        get() {
          throw new DOMException('Storage denied', 'SecurityError')
        },
      })
  })
  await page.goto('/compare/vite')
  await expect(page.locator('canvas')).toBeVisible()
  const toggle = page.getByRole('button', { name: 'Dark mode' })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
})

test('invalid latest-day data can be retried', async ({ page }) => {
  await page.route(
    '**/downloads/point/last-day',
    (route) => route.fulfill({ json: {} }),
    { times: 1 },
  )
  await page.goto('/compare/vite')
  await expect(page.getByRole('alert')).toContainText('Could not check')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('canvas')).toBeVisible()
})

test('switching away from All stops obsolete chunks and keeps the selected range', async ({
  page,
}) => {
  const paths: string[] = []
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/downloads/range/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    paths.push(path)
    if (path.includes('2015-01-10')) await gate
    await route.fallback()
  })
  await page.goto('/compare/vite?range=all')
  await expect.poll(() => paths.length).toBe(1)
  await page.getByRole('button', { name: '7D' }).click()
  await expect(page.getByRole('slider')).toHaveAttribute('max', '6')
  release()
  await page.waitForLoadState('networkidle')
  expect(paths).toEqual([
    '/downloads/range/2015-01-10:2016-05-23/vite',
    '/downloads/range/2023-12-03:2024-12-31/vite',
  ])
  await expect(page.getByRole('slider')).toHaveAttribute('max', '6')
})

test('adding a slow package leaves the first chart usable and preserves selection order', async ({
  page,
}) => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/downloads/range/**/rollup', async (route) => {
    await gate
    await route.fallback()
  })
  await page.goto('/compare/vite')
  const slider = page.getByRole('slider')
  await expect(slider).toBeVisible()
  const input = page.getByLabel('Search npm packages')
  await input.fill('rollup')
  await input.press('Enter')
  await expect(page.getByRole('status')).toContainText('rollup')
  await expect(page.getByRole('rowheader')).toHaveText('vite')
  await slider.press('ArrowLeft')
  await expect(slider).toHaveValue('50')
  await input.fill('react')
  await input.press('Enter')
  await expect(page.getByRole('rowheader')).toHaveText(['vite', 'react'])
  await slider.press('Home')
  release()
  await expect(page.getByRole('rowheader')).toHaveText([
    'vite',
    'rollup',
    'react',
  ])
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(slider).toHaveValue('0')
})

test('retry targets only the failed package and keeps completed results visible', async ({
  page,
}) => {
  let failed = 0
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/downloads/range/**/react', (route) => {
    failed++
    return route.fulfill({ status: 404 })
  })
  await page.route('**/downloads/range/**/rollup', async (route) => {
    await gate
    await route.fallback()
  })
  await page.route(
    '**/downloads/range/**/rollup',
    (route) => route.fulfill({ status: 429 }),
    { times: 1 },
  )
  await page.goto('/compare/vite,rollup,react')
  await expect(page.getByRole('alert')).toHaveCount(2)
  await page
    .getByRole('alert')
    .filter({ hasText: 'rollup' })
    .getByRole('button')
    .click()
  await expect(page.getByRole('status')).toContainText('rollup')
  await expect(page.getByRole('rowheader')).toHaveText('vite')
  await expect(page.locator('canvas')).toBeVisible()
  release()
  await expect(page.getByRole('rowheader')).toHaveText(['vite', 'rollup'])
  expect(failed).toBe(1)
})

test('rejected search text remains focused and editable', async ({ page }) => {
  await page.goto('/compare/vite')
  const input = page.getByLabel('Search npm packages')
  await input.fill('react query')
  await input.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Enter a package name')
  await expect(input).toHaveValue('react query')
  await expect(input).toBeFocused()
  await input.fill('react-query')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await input.press('Enter')
  await expect(input).toHaveValue('')
  await expect(page.getByRole('rowheader')).toHaveText(['vite', 'react-query'])
})

test('a full comparison preserves the search for another attempt', async ({
  page,
}) => {
  await page.goto('/compare/a,b,c,d,e')
  const input = page.getByLabel('Search npm packages')
  await input.fill('vite')
  await input.press('Enter')
  await expect(page.getByRole('alert')).toContainText('limit is five')
  await expect(input).toHaveValue('vite')
  await expect(input).toBeFocused()
  await input.press('Escape')
  await page.getByRole('button', { name: 'Remove e' }).click()
  await input.press('Enter')
  await expect(page.getByRole('rowheader')).toHaveText([
    'a',
    'b',
    'c',
    'd',
    'vite',
  ])
})

test('canonical URLs ignore package order and chart settings', async ({
  page,
}) => {
  const canonical = page.locator('link[rel=canonical]')
  const description = page.locator('meta[name=description]')
  await page.goto('/compare/vue,@types/node,react?scale=log&hide=vue')
  await expect(canonical).toHaveAttribute(
    'href',
    'https://npmdownloads.com/compare/%40types/node%2Creact%2Cvue',
  )
  await expect(description).toHaveAttribute(
    'content',
    /vue vs @types\/node vs react/,
  )
  await page.goto('/embed/react')
  await expect(page.locator('meta[name=robots]')).toHaveAttribute(
    'content',
    'noindex',
  )
  await expect(canonical).toHaveCount(0)
})

test('homepage comparison links are listed in the sitemap', async ({
  page,
  request,
}) => {
  await page.goto('/')
  const links = page
    .getByRole('navigation', { name: 'Popular comparisons' })
    .getByRole('link')
  await expect(links).toHaveCount(3)
  const sitemap = await (await request.get('/sitemap.xml')).text()
  for (const link of await links.all())
    expect(sitemap).toContain(
      `<loc>https://npmdownloads.com${await link.getAttribute('href')}</loc>`,
    )
  await links.first().click()
  await expect(page).toHaveTitle('react vs vue – npm downloads')
})
