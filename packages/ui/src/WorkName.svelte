<script lang="ts">
  import { pages } from '@darkspace/core';
  import type { WorkItem } from '@darkspace/gradescope';
  import ExternalLink from './ExternalLink.svelte';
  import { formatDayAndTime, percentOf } from './format.ts';

  /** `courseId` is Brightspace's, or null for a Gradescope course on its own. */
  let { item, courseId }: { item: WorkItem; courseId: number | null } = $props();
  const { brightspace, gradescope } = $derived(item);
  const href = $derived(brightspace && courseId !== null ? pages.assignment(courseId, brightspace.id) : (gradescope?.url ?? ''));
  const percent = $derived(gradescope && percentOf(gradescope.status));
  const minute = (time: number) => Math.floor(time / 60_000);
  const disagree = $derived(
    brightspace?.dueDate && gradescope?.dueDate && minute(brightspace.dueDate) !== minute(gradescope.dueDate)
      ? `Due ${formatDayAndTime(brightspace.dueDate)} on Brightspace, ${formatDayAndTime(gradescope.dueDate)} on Gradescope`
      : null,
  );
</script>

<span class="name">
  <ExternalLink {href}>{item.name}</ExternalLink>
</span>
{#if gradescope}
  <span class="gradescope note">
    {#if brightspace}<ExternalLink href={gradescope.url}>Gradescope</ExternalLink>{:else}<span>Gradescope</span>{/if}
    · {gradescope.status}{percent ? ` · ${percent}` : ''}
  </span>
{/if}
{#if disagree}<span class="gradescope note">{disagree}</span>{/if}

<style>
  .name > :global(a) {
    color: var(--ink);
    text-decoration: none;
  }
  .name > :global(a:hover) {
    text-decoration: underline;
  }
  .gradescope {
    display: block;
  }
</style>
