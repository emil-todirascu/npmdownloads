<script lang="ts">
  let { label, explanation }: { label: string; explanation: string } = $props()
  const id = $props.id()
  let button: HTMLButtonElement
  let tip: HTMLSpanElement

  function show() {
    const { left, width, top, bottom } = button.getBoundingClientRect()
    tip.showPopover()
    const margin = tip.offsetWidth / 2 + 8
    tip.style.left =
      Math.max(margin, Math.min(left + width / 2, innerWidth - margin)) + 'px'
    const above = top - tip.offsetHeight - 8
    tip.style.top = (above < 8 ? bottom + 8 : above) + 'px'
  }
  function dismiss() {
    if (tip.matches(':popover-open')) tip.hidePopover()
  }
</script>

<svelte:window onscroll={dismiss} onresize={dismiss} />

<th scope="col">
  <button
    bind:this={button}
    class="underline decoration-muted/50 decoration-dotted underline-offset-4 hover:text-ink"
    aria-label={'About ' + label}
    aria-describedby={id}
    onpointerenter={(e) => e.pointerType === 'mouse' && show()}
    onpointerleave={(e) => e.pointerType === 'mouse' && tip.hidePopover()}
    onfocus={() => button.matches(':focus-visible') && show()}
    onblur={() => tip.hidePopover()}
    onclick={show}
  >
    {label}
  </button>
  <span
    bind:this={tip}
    {id}
    role="tooltip"
    popover="auto"
    class="fixed inset-auto m-0 w-60 max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-lg border border-line bg-surface px-3 py-2 text-left text-xs leading-relaxed font-normal whitespace-normal text-ink shadow-md"
  >
    {explanation}
  </span>
</th>
