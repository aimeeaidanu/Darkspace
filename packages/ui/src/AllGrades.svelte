<script lang="ts">
  import type { Course } from '@darkspace/core';
  import GradeRow from './GradeRow.svelte';

  let { current, past }: { current: Course[]; past: Course[] } = $props();

  let showPast = $state(false);
  // A past course's grades are only requested once they're asked for.
  const shown = $derived([...current, ...(showPast ? past : [])].filter((course) => course.canAccess));
</script>

<h1>Grades</h1>
<ul class="rows">
  {#each shown as course (course.id)}
    <GradeRow {course} />
  {:else}
    <li class="muted">None of your courses are open.</li>
  {/each}
</ul>
{#if past.length > 0}
  <button aria-expanded={showPast} onclick={() => (showPast = !showPast)}>
    {showPast ? 'Hide' : 'Show'} past courses ({past.length})
  </button>
{/if}

<style>
  ul {
    margin: 1.1rem 0;
  }
</style>
