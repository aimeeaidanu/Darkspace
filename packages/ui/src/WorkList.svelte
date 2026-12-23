<script lang="ts">
  import type { WorkItem } from '@darkspace/gradescope';
  import { useApp } from './context.ts';
  import { formatDayAndTime, formatRelative } from './format.ts';
  import WorkName from './WorkName.svelte';

  let { items, courseId, empty }: { items: WorkItem[]; courseId: number | null; empty: string } = $props();
  const { clock } = useApp();

  /** Upcoming (soonest first), then undated, then past (latest first). */
  const sections = $derived.by(() => {
    const due = (item: WorkItem) => item.dueDate ?? 0;
    const dated = items.filter((item) => item.dueDate !== null);
    return [
      { label: 'Upcoming', items: dated.filter((item) => due(item) >= clock.now).sort((a, b) => due(a) - due(b)) },
      { label: 'No due date', items: items.filter((item) => item.dueDate === null) },
      { label: 'Past due date', items: dated.filter((item) => due(item) < clock.now).sort((a, b) => due(b) - due(a)) },
    ].filter((section) => section.items.length > 0);
  });
</script>

{#each sections as section (section.label)}
  <h2>{section.label}</h2>
  <ul class="rows">
    {#each section.items as item (item.key)}
      <li>
        <div>
          <WorkName {item} {courseId} />
          {#if item.brightspace?.opensAt && item.brightspace.opensAt > clock.now}
            <p class="note">Opens {formatDayAndTime(item.brightspace.opensAt)}</p>
          {:else if item.brightspace?.closesAt}
            <p class="note">
              {item.brightspace.closesAt > clock.now ? 'Closes' : 'Closed'}
              {formatDayAndTime(item.brightspace.closesAt)}
            </p>
          {/if}
        </div>
        {#if item.dueDate}
          <p class="due">{formatDayAndTime(item.dueDate)}<br /><span class="note">{formatRelative(item.dueDate, clock.now)}</span></p>
        {/if}
      </li>
    {/each}
  </ul>
{:else}
  <p class="muted">{empty}</p>
{/each}

<style>
  h2 {
    margin: 1.5rem 0 0.7rem;
  }
  li {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
  }
  li > div {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .due {
    flex: none;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>
