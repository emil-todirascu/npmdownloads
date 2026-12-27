<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import { SvelteMap } from 'svelte/reactivity'
  import {
    earliest,
    ranges,
    shift,
    windowFor,
    periods,
    total,
    yearChange,
    type Range,
  } from './dates'
  import MetricHeader from './MetricHeader.svelte'
  import { historyFor, metadata } from './npm'
  import type { Exporter } from './Share.svelte'
  import type { View } from './view'
  const chartModule = import('./Chart.svelte')
  let highlight = $state('')
  let {
    view,
    update,
    dark,
    embed,
    latest,
    chart = $bindable(),
  }: {
    view: View
    update: (patch: Partial<View>) => void
    dark: boolean
    embed: boolean
    latest: string
    chart?: Exporter | null
  } = $props()
  const aggregations = [
    { label: 'Daily', view: { interval: 'daily', smooth: false } },
    { label: '7-day avg', view: { interval: 'daily', smooth: true } },
    { label: 'Weekly', view: { interval: 'weekly', smooth: false } },
    { label: 'Monthly', view: { interval: 'monthly', smooth: false } },
  ] as const
  const aggregation = $derived(
    aggregations.find(
      (a) => a.view.interval === view.interval && a.view.smooth === view.smooth,
    )!,
  )
  const metric = $derived(
    view.smooth
      ? '7-day average'
      : view.interval[0].toUpperCase() + view.interval.slice(1) + ' downloads',
  )
  const title = $derived(metric + (view.log ? ' · log scale' : ''))
  const windowDates = $derived(
    windowFor(view.range, latest, view.from, view.to),
  )
  const dates = $derived(periods(windowDates, view.interval, view.smooth))
  const first = $derived(windowDates.first)
  const end = $derived(windowDates.end)
  const names = $derived(view.names)
  // A package keeps its color while others come and go.
  const slots: string[] = Array(5).fill('')
  const colors = $derived.by(() => {
    for (const name of names)
      if (!slots.includes(name))
        slots[slots.findIndex((slot) => !names.includes(slot))] = name
    return names.map(
      (name) => 'var(--color-chart-' + (slots.indexOf(name) + 1) + ')',
    )
  })
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
  const format = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 2,
  })

  const results = new SvelteMap<
    string,
    { controller: AbortController; counts?: number[]; error?: string }
  >()
  const keys = $derived(names.map((name) => first + ':' + end + '/' + name))

  async function load(name: string, key: string) {
    const controller = new AbortController()
    results.set(key, { controller })
    try {
      const counts = await historyFor(name, first, end, controller.signal)
      if (!controller.signal.aborted) results.set(key, { controller, counts })
    } catch (error) {
      if (!controller.signal.aborted)
        results.set(key, {
          controller,
          error:
            error instanceof Error
              ? error.message
              : 'Could not load downloads.',
        })
    }
  }

  $effect.pre(() => {
    const selected = keys
    untrack(() => {
      for (const [key, { controller }] of results) {
        if (selected.includes(key)) continue
        controller.abort()
        results.delete(key)
      }
      selected.forEach((key, i) => {
        if (!results.has(key)) void load(names[i], key)
      })
    })
  })

  onDestroy(() => results.forEach(({ controller }) => controller.abort()))

  const pending = $derived(
    names.filter((_, i) => {
      const result = results.get(keys[i])
      return !result?.counts && !result?.error
    }),
  )
  const rows = $derived(
    names.flatMap((name, i) => {
      const counts = results.get(keys[i])?.counts
      if (!counts) return []
      const values = dates.map((d) => d.sum(counts))
      return [
        {
          name,
          color: colors[i],
          values,
          digits: Math.max(...values.map((v) => number.format(v).length)),
          week: counts.length >= 7 ? total(counts.slice(-7)) : null,
          month: counts.length >= 30 ? total(counts.slice(-30)) : null,
          sum: total(
            counts.slice(
              (Date.parse(windowDates.start) - Date.parse(first)) / 86400000,
            ),
          ),
          change: yearChange(counts),
        },
      ]
    }),
  )
  let hovered = $state<number | null>(null)
  const index = $derived(
    hovered != null && hovered < dates.length ? hovered : dates.length - 1,
  )
  const visible = $derived(rows.filter((r) => !view.hidden.includes(r.name)))

  function changeRange(range: Range) {
    const from = range === 'Custom' ? windowDates.start : ''
    const to = range === 'Custom' ? end : ''
    const interval =
      ranges[range] && ranges[range] <= 30 ? 'daily' : view.interval
    update({
      range,
      from,
      to,
      interval,
      smooth: interval === 'daily' && view.smooth,
    })
  }

  // The view to reset to for each zoomed range, so Back can find it again.
  const zooms = new SvelteMap<string, Partial<View>>()
  const beforeZoom = $derived(
    view.range === 'Custom' ? zooms.get(view.from + view.to) : undefined,
  )
  function zoom(from: string, to: string) {
    const { range, interval, smooth } = view
    zooms.set(
      from + to,
      beforeZoom ?? { range, from: view.from, to: view.to, interval, smooth },
    )
    update({
      range: 'Custom',
      from,
      to,
      interval: shift(from, 30) > to ? 'daily' : interval,
    })
  }

  let typingDate = false
  function commitDate(input: HTMLInputElement, field: 'from' | 'to') {
    typingDate = false
    const previous = field === 'from' ? view.from : end
    if (!input.value || !input.validity.valid) input.value = previous
    else if (input.value !== previous) update({ [field]: input.value })
  }

  function remove(pkg: string) {
    const names = view.names.filter((n) => n !== pkg)
    const hidden = view.hidden.filter((n) => n !== pkg)
    update({ names, hidden: hidden.length === names.length ? [] : hidden })
  }
</script>

{#if embed}
  <h2 class="pr-28 text-sm leading-5 font-semibold">{title}</h2>
{:else}
  <div
    class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
  >
    <h2 class="text-lg font-semibold tracking-tight sm:text-2xl">{metric}</h2>
    <div class="flex flex-wrap items-center gap-3 text-sm text-muted sm:gap-6">
      <select
        class="sm:hidden"
        aria-label="Date range"
        value={view.range}
        onchange={(e) => changeRange(e.currentTarget.value as Range)}
      >
        {#each Object.keys(ranges) as r (r)}<option value={r}>
            {r}
          </option>{/each}
      </select>
      <div role="group" aria-label="Date range" class="hidden sm:flex">
        {#each Object.keys(ranges) as r (r)}
          <button
            class="choice"
            aria-pressed={r === view.range}
            onclick={() => changeRange(r as Range)}
          >
            {r}
          </button>
        {/each}
      </div>
      <select
        class="sm:hidden"
        aria-label="Aggregation"
        value={aggregation.label}
        onchange={(e) =>
          update(aggregations[e.currentTarget.selectedIndex].view)}
      >
        {#each aggregations as { label } (label)}<option value={label}>
            {label}
          </option>{/each}
      </select>
      <div role="group" aria-label="Aggregation" class="hidden sm:flex">
        {#each aggregations as { label, view } (label)}
          <button
            class="choice"
            aria-pressed={label === aggregation.label}
            onclick={() => update(view)}
          >
            {label}
          </button>
        {/each}
      </div>
    </div>
  </div>
  {#if view.range === 'Custom'}
    <div
      class="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted lg:justify-end"
    >
      {#each ['from', 'to'] as const as field (field)}
        <label>
          {field === 'from' ? 'From' : 'To'}
          <input
            type="date"
            min={field === 'from' ? earliest : view.from}
            max={field === 'from' ? end : latest}
            value={field === 'from' ? view.from : end}
            onpointerdown={() => (typingDate = false)}
            onchange={(e) => {
              if (!typingDate) commitDate(e.currentTarget, field)
            }}
            onblur={(e) => commitDate(e.currentTarget, field)}
            onkeydown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              else if (/^\d$/.test(e.key)) typingDate = true
            }}
          />
        </label>
      {/each}
      {#if beforeZoom}
        <button class="action" onclick={() => update(beforeZoom)}>
          Reset zoom
        </button>
      {/if}
    </div>
  {/if}

  <div class="mt-4 flex flex-wrap gap-2">
    {#each names as name, i (name)}
      {const hidden = $derived(view.hidden.includes(name))}
      {const row = $derived(rows.find((r) => r.name === name))}
      <div
        class="flex min-w-0 grow items-center rounded-md border border-line text-sm sm:grow-0"
      >
        <button
          class="flex min-w-0 grow items-center gap-2 px-2 py-1.5 text-left font-mono aria-[pressed=false]:opacity-50"
          aria-pressed={!hidden}
          aria-label={'Show ' + name + ' on chart'}
          title={name}
          onpointerenter={() => (highlight = name)}
          onpointerleave={() => (highlight = '')}
          onfocus={() => (highlight = name)}
          onblur={() => (highlight = '')}
          disabled={!hidden && view.hidden.length === names.length - 1}
          onclick={() =>
            update({
              hidden: hidden
                ? view.hidden.filter((n) => n !== name)
                : [...view.hidden, name],
            })}
        >
          <span
            class="size-2.5 shrink-0 rounded-full"
            style:background={colors[i]}
          ></span>
          <span class="flex min-w-0 flex-col sm:flex-row sm:gap-2">
            <span class={['max-w-48 truncate', hidden && 'line-through']}>
              {name}
            </span>
            {#if row && dates.length > 1}
              <!-- Room for the longest value keeps chips still while inspecting. -->
              <strong
                class="text-xs font-medium sm:text-sm"
                style:min-width={row.digits + 'ch'}
              >
                {number.format(row.values[index])}
              </strong>
            {/if}
          </span>
        </button>
        {#if names.length > 1}<button
            aria-label={'Remove ' + name}
            onclick={() => remove(name)}
            class="px-2 py-1 text-muted hover:text-ink"
          >
            ×
          </button>{/if}
      </div>
    {/each}
    {#if names.length > 1}<button
        class="px-2 py-1.5 text-xs font-medium text-muted hover:text-ink"
        onclick={() => update({ names: [], hidden: [] })}
      >
        Clear all
      </button>{/if}
  </div>
{/if}

{#if windowDates.start > end}
  <p role="alert">This range starts after npm’s latest available day.</p>
{:else}
  {#if pending.length}
    <div
      role="status"
      class={[
        'text-sm wrap-anywhere text-muted',
        rows.length
          ? 'mt-3'
          : 'my-6 grid h-chart place-items-center rounded-lg bg-line/40 motion-safe:animate-pulse',
      ]}
    >
      Loading {pending.join(', ')}…
    </div>
  {/if}
  {#each names as name, i (name)}
    {const error = $derived(results.get(keys[i])?.error)}
    {#if error}
      <p role="alert" class="mt-4 text-sm wrap-anywhere">
        {name} · {error}
        <button class="underline" onclick={() => load(name, keys[i])}>
          Retry
        </button>
      </p>
    {/if}
  {/each}
  {#if rows.length}
    {#if dates.length < 2}
      <p class="py-16 text-center text-muted">
        Choose a longer range or a shorter interval to show two complete
        periods.
      </p>
    {:else if !visible.length}
      {#if !pending.length}<p class="py-16 text-center text-muted">
          No visible data. Show another package or change the range.
        </p>{/if}
    {:else}
      {#await chartModule}
        <p role="status" class="h-chart py-28 text-center text-muted">
          Loading chart…
        </p>
      {:then module}
        <module.default
          bind:this={chart}
          bind:hovered
          {index}
          {dates}
          smooth={view.smooth}
          rows={visible}
          monthly={view.interval === 'monthly'}
          log={view.log}
          {dark}
          {highlight}
          zoom={embed ? undefined : zoom}
          toggleLog={() => update({ log: !view.log })}
          {title}
        />
      {:catch}
        <p role="alert">
          Could not load the chart. <button
            class="underline"
            onclick={() => location.reload()}
          >
            Reload
          </button>
        </p>
      {/await}
    {/if}
    {#if !embed}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users need arrow scrolling on narrow screens) -->
      <div
        class="overflow-x-auto"
        role="region"
        aria-label="Scrollable package statistics"
        tabindex="0"
      >
        <table
          aria-label="Package download comparison"
          class="w-full text-right text-sm whitespace-nowrap"
        >
          <thead class="text-muted">
            <tr>
              <th>Package</th>
              {#each [7, 30] as days (days)}
                <MetricHeader
                  label={days + ' days'}
                  explanation={`Downloads over the ${days} days ending ${end} (UTC).`}
                />
              {/each}
              <MetricHeader
                label="Period total"
                explanation={`All downloads from ${windowDates.start} through ${end} (UTC), including partial weeks and months.`}
              />
              <MetricHeader
                label="1Y change"
                explanation={`Downloads over the 30 days ending ${end} (UTC), compared with the same 30 days a year earlier.`}
              />
              <th>Latest</th>
            </tr>
          </thead>
          <tbody class="font-mono">
            {#each rows as row (row.name)}
              <tr>
                <th scope="row">
                  <span
                    class="mr-2 inline-block size-2 rounded-full"
                    style:background={row.color}
                  ></span><a
                    class="inline-block max-w-48 truncate align-middle hover:underline"
                    title={row.name}
                    href={'https://www.npmjs.com/package/' + row.name}
                  >
                    {row.name}
                  </a>
                </th>
                {#each [row.week, row.month, row.sum] as value, i (i)}
                  <td title={value?.toLocaleString('en-US')}>
                    {value === null ? '—' : format.format(value)}
                  </td>
                {/each}
                <td
                  class={{
                    'text-chart-4': row.change != null && row.change > 0,
                    'text-chart-5': row.change != null && row.change < 0,
                  }}
                >
                  {row.change == null
                    ? '—'
                    : (row.change > 0 ? '+' : '') + row.change.toFixed(1) + '%'}
                </td>
                <td>
                  {#await metadata(row.name)}…{:then meta}{#if meta.github}<a
                        class="hover:underline"
                        aria-label={row.name +
                          ' ' +
                          meta.version +
                          ' on GitHub'}
                        href={meta.github}
                      >
                        {meta.version} ↗
                      </a>{:else}{meta.version}{/if}{:catch}—{/await}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/if}
{/if}
