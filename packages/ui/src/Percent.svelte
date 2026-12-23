<script lang="ts">
  import { percentOf } from './format.ts';

  /** Follows a grade such as "45 / 50" with its percentage. Shows nothing for other grades. */
  let { grade }: { grade: string } = $props();
  const percent = $derived(percentOf(grade));
</script>

{#if percent}<span title="Calculated from the score">{percent}</span>{/if}

<style>
  span {
    color: var(--muted);
    font-weight: 400;
    white-space: nowrap;
  }
</style>
