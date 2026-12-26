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

const sans = "'Geist Variable', sans-serif"
const mono = "'Geist Mono Variable', monospace"

export async function downloadChart(
  options: uPlot.Options,
  data: uPlot.AlignedData,
  values: string[],
  title: string,
  subtitle: string,
  end: string,
  background: string,
  ink: string,
) {
  await document.fonts.ready
  // Render at a fixed width so a phone produces the same layout as a desktop.
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 900
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = background
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = ink
  ctx.font = '600 42px ' + sans
  ctx.fillText(title, 60, 78)
  ctx.font = '24px ' + sans
  ctx.fillText(subtitle, 60, 124)
  ctx.textAlign = 'right'
  ctx.fillText('npm downloads', 1540, 76)
  ctx.textAlign = 'left'
  let x = 60,
    y = 180
  for (const [i, series] of options.series.slice(1).entries()) {
    const label = series.label + ' '
    ctx.font = '22px ' + mono
    const valueWidth = ctx.measureText(values[i]).width
    const labelWidth = Math.min(1420 - valueWidth, ctx.measureText(label).width)
    const width = labelWidth + valueWidth
    if (x + width + 28 > 1540) {
      x = 60
      y += 38
    }
    ctx.fillStyle = String(series.stroke)
    ctx.beginPath()
    ctx.arc(x + 8, y - 7, 8, 0, 2 * Math.PI)
    ctx.fill()
    ctx.fillStyle = ink
    ctx.fillText(label, x + 28, y, labelWidth)
    ctx.font = '600 22px ' + mono
    ctx.fillText(values[i], x + 28 + labelWidth, y)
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
            font: '20px ' + sans,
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
  download(blob, end + '.png')
}
