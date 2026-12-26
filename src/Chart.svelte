<script lang="ts">
  import uPlot from 'uplot'
  import 'uplot/dist/uPlot.min.css'
  import type { Period } from './dates'

  let {
    dates,
    rows,
    smooth,
    monthly,
    log,
    dark,
    title,
    highlight,
    index,
    hovered = $bindable(),
    zoom,
    toggleLog,
  }: {
    dates: Period[]
    rows: {
      name: string
      color: string
      values: number[]
    }[]
    smooth: boolean
    monthly: boolean
    log: boolean
    dark: boolean
    title: string
    highlight: string
    index: number
    hovered: number | null
    zoom?: (from: string, to: string) => void
    toggleLog: () => void
  } = $props()
  let host: HTMLDivElement
  let plot = $state.raw<uPlot>()
  let selecting = $state(false)
  let options: uPlot.Options
  // A 7-day average belongs to its last day. Its earlier days are only warm-up.
  const startOf = (period: Period) => (smooth ? period.end : period.start)

  export async function save(format: 'png' | 'csv') {
    if (!plot) return
    // The view can change while the export code loads.
    const periods = dates
    const packages = rows
    const unit = smooth ? ' (7-day average)' : ''
    const original = plot
    const settings = options
    const label = title
    const last = dates.at(-1)!
    const subtitle =
      formatRange(startOf(dates[0]), last.end) +
      ' · values for ' +
      formatRange(last.start, last.end)
    const style = getComputedStyle(document.documentElement)
    const background = style.backgroundColor,
      ink = style.color
    const { downloadChart, downloadCsv } = await import('./export')
    if (format === 'csv') downloadCsv(periods, packages, unit)
    else
      await downloadChart(
        settings,
        original.data,
        packages.map((row) => compact.format(row.values.at(-1)!)),
        label,
        subtitle,
        last.end,
        background,
        ink,
      )
  }

  $effect(() => {
    const position = rows.findIndex((r) => r.name === highlight)
    plot?.setSeries(position < 0 ? null : position + 1, { focus: true })
  })

  function inspect(i: number) {
    if (plot)
      plot.setCursor({ left: plot.valToPos(plot.data[0][i], 'x'), top: 100 })
  }

  let inspectedTime: number | undefined
  const current = $derived(dates[index])
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
  const day = 86400
  const compact = new Intl.NumberFormat('en', {
    notation: 'compact',
    maximumFractionDigits: 2,
  })
  const date = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const formatRange = (start: string, end: string) =>
    date.formatRange(new Date(start), new Date(end))

  function logRange(min: number | null, max: number | null): [number, number] {
    if (!min || !max) return [1, 10]
    const low = 10 ** Math.floor(Math.log10(min))
    const high = 10 ** Math.floor(Math.log10(max))
    return [Math.floor(min / low) * low, (Math.floor(max / high) + 1) * high]
  }

  // Lines at 1, 10, 100 are enough unless the data spans less than that.
  function magnitudes(ticks: number[]) {
    const lines = ticks.map((v) => (Number.isInteger(Math.log10(v)) ? v : null))
    return lines.filter((v) => v != null).length > 1 ? lines : ticks
  }

  $effect(() => {
    host.style.colorScheme = dark ? 'dark' : 'light'
    const style = getComputedStyle(host)
    const axis = {
      stroke: style.color,
      ticks: { show: false },
      font: '12px system-ui',
    }
    const colors = rows.map((row) => {
      host.style.outlineColor = row.color
      return style.outlineColor
    })
    // An export reuses these options, so they must not follow later changes.
    const logarithmic = log
    options = {
      focus: { alpha: 0.22 },
      width: host.clientWidth,
      height: host.clientHeight,
      // The last month label is centered on the last point and needs room.
      padding: [null, monthly ? 30 : null, null, null],
      tzDate: (seconds) => uPlot.tzDate(new Date(seconds * 1000), 'UTC'),
      legend: { show: false },
      cursor: { y: false, drag: { x: !!zoom, setScale: false, dist: 10 } },
      scales: {
        y: {
          distr: logarithmic ? 3 : 1,
          range: (_, min, max) =>
            logarithmic ? logRange(min, max) : [0, Math.max(1, max * 1.1)],
        },
      },
      axes: [
        {
          ...axis,
          grid: { show: false },
          space: 80,
          incrs: [
            1, 2, 3, 5, 7, 10, 15, 30, 60, 90, 120, 180, 365, 730, 1825, 3650,
            7300,
          ]
            .filter((days) => !monthly || days >= 30)
            .map((days) => days * day),
          values: [
            [365 * day, '{YYYY}'],
            [30 * day, '{MMM} {YYYY}'],
            [day, '{MMM} {D}'],
          ],
        },
        {
          ...axis,
          size: 60,
          grid: {
            stroke: style.borderColor,
            dash: [4, 5],
            filter: (_, ticks) => (logarithmic ? magnitudes(ticks) : ticks),
          },
          // A log axis blanks out the ticks that would crowd each other.
          values: (_, ticks: (number | null)[]) =>
            ticks.map((v) => (v == null ? '' : compact.format(v))),
        },
      ],
      series: [
        {},
        ...rows.map((row, i) => ({
          label: row.name,
          stroke: colors[i],
          width: 2.5,
          points: { show: dates.length < 12 },
        })),
      ],
      hooks: {
        ready: [
          (chart) => {
            if (inspectedTime == null) return
            const index = chart.data[0].indexOf(inspectedTime)
            if (index >= 0) inspect(index)
          },
        ],
        setSelect: [
          (chart) => {
            const { left, width } = chart.select
            const first = chart.posToIdx(left)
            const last = chart.posToIdx(left + width)
            chart.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false)
            if (width < 10 || first === last) return
            selecting = false
            zoom?.(startOf(dates[first]), dates[last].end)
          },
        ],
        setCursor: [
          ({ cursor }) => {
            hovered = cursor.idx ?? null
          },
        ],
      },
    }
    const chart = new uPlot(
      options,
      [
        // Month labels mark the first day, so monthly points belong there too.
        dates.map((p) => Date.parse(monthly ? p.start : p.end) / 1000),
        ...rows.map((row) => row.values),
      ],
      host,
    )
    let anchor = 0
    // uPlot handles the mouse. Touch inspects values unless Zoom is on.
    function touch(event: PointerEvent) {
      if (event.pointerType === 'mouse') return
      const { left, width, height } = chart.over.getBoundingClientRect()
      const x = Math.max(0, Math.min(width, event.clientX - left))
      if (event.type === 'pointerdown') anchor = x
      if (selecting)
        chart.setSelect(
          {
            left: Math.min(anchor, x),
            top: 0,
            width: Math.abs(x - anchor),
            height,
          },
          event.type === 'pointerup',
        )
      else chart.setCursor({ left: x, top: 100 })
    }
    chart.over.style.touchAction = 'pan-y pinch-zoom'
    chart.over.onpointerdown = touch
    chart.over.onpointermove = touch
    chart.over.onpointerup = touch
    chart.over.onpointercancel = () =>
      chart.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false)
    plot = chart
    const resize = new ResizeObserver(() =>
      chart.setSize({ width: host.clientWidth, height: host.clientHeight }),
    )
    resize.observe(host)
    return () => {
      resize.disconnect()
      inspectedTime =
        chart.cursor.idx == null ? undefined : chart.data[0][chart.cursor.idx]
      chart.destroy()
      plot = undefined
      hovered = null
    }
  })
</script>

<div class="mt-4 flex items-center justify-between gap-2">
  <span class="text-sm text-muted">
    {formatRange(current.start, current.end)}
  </span>
  {#if zoom}
    <div class="flex shrink-0 items-center gap-3">
      <label class="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={log} onchange={toggleLog} /> Log scale
      </label>
      <button
        class="action hidden aria-pressed:bg-line pointer-coarse:block"
        aria-pressed={selecting}
        onclick={() => (selecting = !selecting)}
      >
        Zoom
      </button>
    </div>
  {/if}
</div>
<!-- An embed cannot zoom and has no package controls to show the values. -->
{#if !zoom}
  <div class="flex flex-wrap items-baseline gap-x-5 gap-y-1 py-3 text-sm">
    {#each rows as row (row.name)}
      <span class="flex min-w-0 items-center gap-2 font-mono">
        <span class="size-2 shrink-0 rounded-full" style:background={row.color}
        ></span>
        <span class="max-w-40 truncate" title={row.name}>{row.name}</span>
        <strong class="font-medium">
          {number.format(row.values[index])}
        </strong>
      </span>
    {/each}
  </div>
{/if}
<!-- An embed gives the chart whatever height is left in its frame. -->
<div
  class="relative h-chart in-[.embed]:h-auto in-[.embed]:min-h-0 in-[.embed]:flex-1"
>
  <div
    bind:this={host}
    class="h-full border-line text-muted"
    aria-hidden="true"
  ></div>
  <input
    type="range"
    min="0"
    max={dates.length - 1}
    value={index}
    aria-label="Inspect chart by date"
    aria-valuetext={current.start +
      ' to ' +
      current.end +
      ', ' +
      rows.map((r) => r.name + ' ' + number.format(r.values[index])).join(', ')}
    class="sr-only focus:not-sr-only focus:absolute focus:inset-x-0 focus:bottom-0 focus:w-full"
    oninput={(e) => inspect(e.currentTarget.valueAsNumber)}
    onblur={() => plot?.setCursor({ left: -10, top: -10 })}
  />
</div>
