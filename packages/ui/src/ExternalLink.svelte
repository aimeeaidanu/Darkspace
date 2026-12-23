<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useApp } from './context.ts';
  import { safeUrl } from './links.ts';

  let { href, children }: { href: string; children: Snippet } = $props();
  const { platform } = useApp();
  const url = $derived(safeUrl(href));

  function open(event: MouseEvent) {
    if (!platform.openExternal || !url) return;
    event.preventDefault();
    platform.openExternal(url);
  }
</script>

{#if url}
  <a href={url} target="_blank" rel="noopener noreferrer" onclick={open}>{@render children()}</a>
{:else}
  <span>{@render children()}</span>
{/if}
