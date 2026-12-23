<script lang="ts">
  import type { Course } from '@darkspace/core';
  import { useApp } from './context.ts';
  import { formatScore } from './format.ts';
  import Percent from './Percent.svelte';
  import { useResource } from './useResource.svelte.ts';

  /** Fits on one line. The grade is Brightspace's own; at most its percentage is added. `quiet` says nothing if there is none. */
  let { course, quiet = false }: { course: Course; quiet?: boolean } = $props();
  const { client } = useApp();
  const final = useResource(() => client.finalGrade(course.id));
  const { data: grade, error } = $derived(final.current);
  const text = $derived(grade ? (grade.displayed ?? formatScore(grade.points, grade.maxPoints)) : '');
  // An expired session has its own banner.
  const failed = $derived(error !== null && error.kind !== 'signed-out');
</script>

{#if grade}
  <p>
    <span class="note">{failed ? 'Final grade, not up to date' : 'Final grade'}</span>
    <strong>{text}</strong>
    <span class="percent"><Percent grade={text} /></span>
  </p>
{:else if grade === null}
  {#if !quiet}<p class="note">No final grade</p>{/if}
{:else if failed}
  <p class="note">Couldn't load final grade</p>
{/if}

<style>
  p {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    flex: none;
  }
  .percent {
    font-size: 1.2rem;
  }
  .percent:empty {
    display: none;
  }
  strong {
    font-size: 1.7rem;
    line-height: 1.1;
    color: var(--accent);
  }
</style>
