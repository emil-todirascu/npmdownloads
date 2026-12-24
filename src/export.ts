import uPlot from 'uplot'
import type { Period } from './dates'

function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.download = 'npm-downloads-' + name
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export function downloadCsv(
  dates: Period[],
  rows: { name: string; values: number[] }[],
  unit: string,
) {
  // npm package names never contain commas or quotes, so nothing needs escaping.
  const lines = [
    ['start', 'end', ...rows.map((row) => row.name + unit)],
    ...dates.map(({ start, end }, i) => [
      start,
      end,
      ...rows.map(({ values }) => Number(values[i].toFixed(2))),
    ]),
  ]
  download(
    new Blob([lines.map((line) => line.join(',') + '\n').join('')], {
      type: 'text/csv',
    }),
    dates.at(-1)!.end + '.csv',
  )
}

export async function downloadChart(
  options: uPlot.Options,
  data: uPlot.AlignedData,
  title: string,
  range: string,
  background: string,
  ink: string,
) {
  // Render at a fixed width so a phone produces the same layout as a desktop.
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 900
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = background
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = ink
  ctx.font = '600 42px system-ui'
  ctx.fillText(title, 60, 78)
  ctx.font = '24px system-ui'
  ctx.fillText(range, 60, 124)
  ctx.textAlign = 'right'
  ctx.fillText('npm downloads', 1540, 76)
  ctx.textAlign = 'left'
  ctx.font = '22px monospace'
  let x = 60,
    y = 180
  for (const series of options.series.slice(1)) {
    const label = String(series.label)
    const width = Math.min(1420, ctx.measureText(label).width)
    if (x + width + 28 > 1540) {
      x = 60
      y += 38
    }
    ctx.fillStyle = String(series.stroke)
    ctx.beginPath()
    ctx.arc(x + 8, y - 7, 8, 0, 2 * Math.PI)
    ctx.fill()
    ctx.fillStyle = ink
    ctx.fillText(label, x + 28, y, 1420)
    x += width + 72
  }
  const height = 840 - y
  const image = await new Promise<uPlot>(
    (resolve) =>
      new uPlot(
        {
          ...options,
          width: 1480,
          padding: [null, 52, null, null],
          height,
          axes: options.axes!.map((axis, i) => ({
            ...axis,
            font: '20px system-ui',
            size: i ? 118 : 48,
            space: i ? 64 : 140,
          })),
          series: options.series.map((s, i) => (i ? { ...s, width: 4 } : s)),
          cursor: { show: false },
          hooks: { ready: [resolve] },
        },
        data,
        document.createElement('div'),
      ),
  )
  ctx.drawImage(image.ctx.canvas, 60, y + 20, 1480, height)
  image.destroy()
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve),
  )
  if (!blob) throw new Error('PNG generation failed')
  download(blob, range.slice(-10) + '.png')
}
