<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity'
  import Sun from '@lucide/svelte/icons/sun'
  import Moon from '@lucide/svelte/icons/moon'
  import logo from '../assets/logo.svg'
  import Comparison from './Comparison.svelte'
  import Search from './Search.svelte'
  import Share, { type Exporter } from './Share.svelte'
  import { latestDay, validName } from './npm'
  import { comparisonPath, pathFor, readView, type View } from './view'

  let view = $state.raw(readView(new URL(location.href)))
  let latest = $state.raw(latestDay())
  let chart = $state.raw<Exporter | null>()

  function update(patch: Partial<View>) {
    const next = { ...view, ...patch, home: false, rejected: false }
    const path = pathFor(next)
    if (location.pathname + location.search !== path)
      history.pushState(null, '', path)
    view = next
  }

  function select(name: string) {
    if (!validName(name))
      return 'Enter a package name like vite or @types/node.'
    if (view.names.includes(name))
      update({ hidden: view.hidden.filter((n) => n !== name) })
    else if (view.names.length === 5)
      return 'Remove a package to compare another. The limit is five.'
    else update({ names: [...view.names, name] })
    return ''
  }

  const popular = [
    ['react', 'vue'],
    ['svelte', 'vue'],
    ['vite', 'webpack'],
  ]
  const isComparison = $derived(!view.home && view.names.length > 0)
  const title = $derived(
    isComparison
      ? view.names.join(' vs ') + ' – npm downloads'
      : 'npm downloads – Compare npm package downloads',
  )

  const description = document.querySelector<HTMLMetaElement>(
    'meta[name="description"]',
  )!
  const homeDescription = description.content
  $effect(() => {
    description.content = !isComparison
      ? homeDescription
      : view.names.length === 1
        ? `Track ${view.names[0]} npm downloads over time, including weekly and monthly totals and year-over-year change.`
        : `Compare npm downloads for ${view.names.join(' vs ')} over time, including weekly and monthly totals and year-over-year change.`
  })

  // An embed is only ever loaded at its own address, with no way to navigate.
  const embed = location.pathname.startsWith('/embed/')

  let theme = $state('system')
  try {
    theme =
      (embed
        ? new URL(location.href).searchParams.get('theme')
        : localStorage.getItem('theme')) ?? 'system'
  } catch {
    // Browsers can deny access to site storage.
  }

  const systemDark = new MediaQuery('(prefers-color-scheme: dark)')
  const dark = $derived(
    theme === 'dark' || (theme !== 'light' && systemDark.current),
  )

  $effect.pre(() => {
    document.documentElement.classList.toggle('dark', dark)
    if (embed) return
    try {
      localStorage.setItem('theme', theme)
    } catch {
      // Keep using the selected theme in memory.
    }
  })
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="theme-color" content={dark ? '#0a0a0a' : '#fafafa'} />
  {#if embed || !view.names.length}
    <meta name="robots" content="noindex" />
  {:else}
    <link
      rel="canonical"
      href={'https://npmdownloads.com' +
        (view.home ? '/' : comparisonPath(view.names))}
    />
  {/if}
</svelte:head>

<svelte:window
  onpopstate={() => {
    view = readView(new URL(location.href))
  }}
/>

{#snippet comparison()}
  {#await latest}
    <p role="status">Checking latest npm data…</p>
  {:then day}
    {#if view.names.length}<Comparison
        {view}
        {update}
        {dark}
        {embed}
        bind:chart
        latest={day}
      />{/if}
  {:catch}
    <p role="alert">
      Could not check the latest npm data. <button
        class="underline"
        onclick={() => (latest = latestDay())}
      >
        Retry
      </button>
    </p>
  {/await}
{/snippet}

{#if embed}
  <main class="embed relative flex h-dvh flex-col px-4 pt-4">
    <a
      class="absolute top-4 right-4 flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
      href={pathFor(view)}
      target="_blank"
      rel="noopener"
    >
      <img src={logo} alt="" class="size-5" />
      npm downloads
    </a>
    {#if !view.names.length}
      <p role="alert" class="text-sm">No valid packages in this link.</p>
    {/if}
    {@render comparison()}
  </main>
{:else}
  <div class="mx-auto max-w-[1600px] px-4 sm:px-8">
    <header
      class="flex flex-wrap items-center justify-between gap-4 border-b border-line py-5"
    >
      <h1 class="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <img src={logo} alt="" class="size-10" />
        npm downloads
      </h1>
      <Search {select} />
      <div class="-mr-2 flex items-center gap-1 pointer-coarse:-mr-3">
        <button
          aria-label="Dark mode"
          aria-pressed={dark}
          title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          onclick={() => (theme = dark ? 'light' : 'dark')}
          class="grid size-9 place-items-center rounded-md text-muted hover:bg-line hover:text-ink pointer-coarse:size-11"
        >
          <Sun
            size={18}
            aria-hidden="true"
            class={[
              'col-start-1 row-start-1 motion-safe:transition motion-safe:duration-200',
              !dark && 'scale-50 -rotate-45 opacity-0',
            ]}
          />
          <Moon
            size={18}
            aria-hidden="true"
            class={[
              'col-start-1 row-start-1 motion-safe:transition motion-safe:duration-200',
              dark && 'scale-50 rotate-45 opacity-0',
            ]}
          />
        </button>
        <Share {view} {dark} {chart} />
      </div>
    </header>
    {#if view.rejected}
      <p role="alert" class="mt-4 text-sm">
        {view.names.length
          ? 'Some packages were skipped. A comparison supports up to five valid package names.'
          : 'No valid packages in this link. Search for a package to get started.'}
      </p>
    {/if}
    <main class="py-8">
      {#if !view.names.length && !view.rejected}
        <p class="py-16 text-center text-muted">
          Search for a package to get started.
        </p>
      {/if}
      {@render comparison()}
    </main>
    <footer class="pb-8 text-xs text-muted">
      {#if view.home}
        <nav
          aria-label="Popular comparisons"
          class="mb-4 flex flex-wrap items-center gap-x-4"
        >
          <span class="max-sm:basis-full">Popular comparisons</span>
          {#each popular as names (names)}
            <a
              class="py-3 text-ink hover:underline"
              href={comparisonPath(names)}
            >
              {names.join(' vs ')}
            </a>
          {/each}
        </nav>
      {/if}
      Not affiliated with npm, Inc.
    </footer>
  </div>
{/if}
