<script lang="ts">
  import Search from '@lucide/svelte/icons/search'
  import { search } from './npm'

  let { select }: { select: (name: string) => string } = $props()
  let input: HTMLInputElement
  let query = $state('')
  let focused = $state(false)
  let active = $state(-1)
  let results = $state<Awaited<ReturnType<typeof search>>>([])
  let status = $state('')
  let error = $state('')
  const term = $derived(query.trim())
  const open = $derived(focused && !!term)

  $effect(() => {
    if (!open) return
    const text = term
    let cancelled = false
    active = -1
    results = []
    status = 'Searching…'
    const timer = setTimeout(async () => {
      try {
        const matches = await search(text)
        if (cancelled) return
        results = matches
        status = matches.length ? '' : 'No matches'
      } catch {
        if (!cancelled)
          status =
            'Search unavailable. Press Enter to open an exact package name.'
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  })

  function choose(name: string) {
    error = select(name)
    if (error) return
    query = ''
    input.blur()
  }

  function navigate(event: KeyboardEvent) {
    if (event.isComposing) return
    if (event.key === 'Escape') input.blur()
    if (event.key === 'Enter' && term) choose(results[active]?.name ?? term)
    if (
      open &&
      results.length &&
      ['ArrowDown', 'ArrowUp'].includes(event.key)
    ) {
      event.preventDefault()
      active =
        event.key === 'ArrowDown'
          ? (active + 1) % results.length
          : active <= 0
            ? results.length - 1
            : active - 1
      document
        .getElementById('option-' + active)
        ?.scrollIntoView({ block: 'nearest' })
    }
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (
      !event.altKey &&
      !event.isComposing &&
      ((event.key === '/' &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLSelectElement)) ||
        (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)))
    ) {
      event.preventDefault()
      input.focus()
      input.select()
    }
  }}
/>

<div class="relative order-last w-full sm:order-none sm:max-w-lg sm:flex-1">
  <div
    class="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-muted focus-within:border-focus"
  >
    <Search size={16} aria-hidden="true" />
    <input
      bind:this={input}
      bind:value={query}
      role="combobox"
      aria-label="Search npm packages"
      aria-autocomplete="list"
      aria-expanded={open}
      aria-controls={open ? 'packages' : undefined}
      aria-keyshortcuts="/ Control+k Meta+k"
      aria-activedescendant={open && active >= 0
        ? 'option-' + active
        : undefined}
      autocomplete="off"
      spellcheck="false"
      placeholder="Add package to compare…"
      class="min-w-0 flex-1 text-ink outline-none! sm:text-sm"
      onfocus={() => (focused = true)}
      oninput={() => (error = '')}
      onblur={() => {
        focused = false
        error = ''
      }}
      onkeydown={navigate}
    />
    <kbd
      class="rounded border border-line px-1.5 text-xs pointer-coarse:hidden"
    >
      /
    </kbd>
  </div>
  {#if open}
    <div
      class="absolute inset-x-0 top-full z-10 mt-2 overflow-hidden rounded-lg border border-line bg-surface text-sm shadow-lg"
    >
      {#if error}<p role="alert" class="p-3">{error}</p>{:else if status}<p
          role="status"
          class="p-3 text-muted"
        >
          {status}
        </p>{/if}
      <ul
        role="listbox"
        id="packages"
        aria-label="Packages"
        class="max-h-[min(18rem,45dvh)] overflow-auto overscroll-contain"
      >
        {#each results as item, i (item.name)}
          <!-- svelte-ignore a11y_click_events_have_key_events (keyboard navigation stays on the combobox) -->
          <li
            role="option"
            id={'option-' + i}
            aria-selected={active === i}
            class="cursor-pointer px-3 py-2 hover:bg-line aria-selected:bg-line"
            onmousedown={(e) => e.preventDefault()}
            onclick={() => choose(item.name)}
          >
            <div class="truncate font-mono">{item.name}</div>
            <div class="truncate text-xs text-muted">
              {item.description ?? ''}
            </div>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</div>
