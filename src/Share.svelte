<script lang="ts" module>
  export type Exporter = { save: (format: 'png' | 'csv') => Promise<void> }
</script>

<script lang="ts">
  import Check from '@lucide/svelte/icons/check'
  import Code from '@lucide/svelte/icons/code-xml'
  import Image from '@lucide/svelte/icons/image'
  import Link from '@lucide/svelte/icons/link'
  import Share from '@lucide/svelte/icons/share-2'
  import Table from '@lucide/svelte/icons/table'
  import { embedCode, pathFor, type View } from './view'

  let {
    view,
    dark,
    chart,
  }: { view: View; dark: boolean; chart?: Exporter | null } = $props()
  const id = $props.id()
  const exports = [
    { format: 'png', label: 'Save as PNG', Icon: Image },
    { format: 'csv', label: 'Download CSV', Icon: Table },
  ] as const
  let button: HTMLButtonElement
  let menu: HTMLDivElement
  let copied = $state(false)
  let exporting = false
  let failed = $state(false)
  let timer: ReturnType<typeof setTimeout>

  function place() {
    const { right, bottom } = button.getBoundingClientRect()
    menu.style.top = bottom + scrollY + 8 + 'px'
    menu.style.right =
      Math.max(16, document.documentElement.clientWidth - right) + 'px'
    failed = false
  }

  async function copy(label: string, text: string) {
    menu.hidePopover()
    try {
      await navigator.clipboard.writeText(text)
      copied = true
      clearTimeout(timer)
      timer = setTimeout(() => (copied = false), 2000)
    } catch {
      window.prompt(label, text)
    }
  }

  async function save(format: 'png' | 'csv') {
    if (exporting) return
    exporting = true
    failed = false
    try {
      await chart?.save(format)
      menu.hidePopover()
    } catch {
      failed = true
    } finally {
      exporting = false
    }
  }
</script>

<svelte:window onresize={() => menu.hidePopover()} />

<button
  bind:this={button}
  title="Share"
  class="grid size-9 place-items-center rounded-md text-muted enabled:hover:bg-line enabled:hover:text-ink disabled:opacity-50 pointer-coarse:size-11"
  disabled={!view.names.length}
  popovertarget={id}
>
  {#if copied}
    <Check size={18} aria-hidden="true" />
  {:else}
    <Share size={18} aria-hidden="true" />
  {/if}
  <span class="sr-only" aria-live="polite">{copied ? 'Copied!' : 'Share'}</span>
</button>
<div
  bind:this={menu}
  {id}
  popover="auto"
  role="group"
  aria-label="Share options"
  onbeforetoggle={(e) => e.newState === 'open' && place()}
  class="absolute inset-auto m-0 w-48 rounded-lg border border-line bg-surface p-1 text-sm text-ink shadow-lg"
>
  <button
    class="menu-item"
    onclick={() => copy('Copy link', location.origin + pathFor(view))}
  >
    <Link size={16} aria-hidden="true" /> Copy link
  </button>
  <button
    class="menu-item"
    onclick={() =>
      copy('Copy embed code', embedCode(view, dark, location.origin))}
  >
    <Code size={16} aria-hidden="true" /> Copy embed code
  </button>
  {#each exports as { format, label, Icon } (format)}
    <button class="menu-item" disabled={!chart} onclick={() => save(format)}>
      <Icon size={16} aria-hidden="true" />
      {label}
    </button>
  {/each}
  {#if failed}
    <p role="alert" class="px-3 py-2">Could not export. Please try again.</p>
  {/if}
</div>
