<script lang="ts" generics="T">
  import type { Resource } from '@darkspace/core';
  import type { Snippet } from 'svelte';
  import { useApp } from './context.ts';
  import { explain, formatAgo } from './format.ts';
  import { useResource } from './useResource.svelte.ts';

  let { resource, what, children }: { resource: Resource<T>; what: string; children: Snippet<[T]> } = $props();
  const { clock } = useApp();
  const snapshot = useResource(() => resource);
  const { data, error, savedAt } = $derived(snapshot.current);
</script>

{#if data === undefined}
  {#if error}
    <p class="muted" role="status">{explain(error, what)}</p>
  {:else}
    <p class="muted" role="status">Loading {what}…</p>
  {/if}
{:else}
  {#if error && error.kind !== 'signed-out'}
    <p class="warning" role="status">
      {explain(error, what)} Showing the copy from {formatAgo(savedAt ?? 0, clock.now)}.
    </p>
  {/if}
  {@render children(data)}
{/if}

<style>
  .warning {
    margin-bottom: 1rem;
  }
</style>
