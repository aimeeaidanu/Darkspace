<script lang="ts">
  import { pages, type Assignment, type Course } from '@darkspace/core';
  import { useApp } from './context.ts';
  import ExternalLink from './ExternalLink.svelte';
  import { formatDayAndTime, formatRelative } from './format.ts';
  import ResourceView from './ResourceView.svelte';

  let { course }: { course: Course } = $props();
  const { client, clock } = useApp();

  /** Upcoming (soonest first), then undated, then past (latest first). */
  function sections(assignments: Assignment[]) {
    const due = (item: Assignment) => item.dueDate ?? 0;
    const dated = assignments.filter((item) => item.dueDate !== null);
    return [
      { label: 'Upcoming', items: dated.filter((item) => due(item) >= clock.now).sort((a, b) => due(a) - due(b)) },
      { label: 'No due date', items: assignments.filter((item) => item.dueDate === null) },
      { label: 'Past due date', items: dated.filter((item) => due(item) < clock.now).sort((a, b) => due(b) - due(a)) },
    ].filter((section) => section.items.length > 0);
  }
</script>

<p class="note">
  Quizzes and exams aren't included. <ExternalLink href={pages.quizzes(course.id)}>Open quizzes</ExternalLink>
</p>

<ResourceView resource={client.assignments(course.id)} what="assignments">
  {#snippet children(assignments)}
    {#each sections(assignments) as section (section.label)}
      <h2>{section.label}</h2>
      <ul class="rows">
        {#each section.items as item (item.id)}
          <li>
            <div>
              <ExternalLink href={pages.assignment(course.id, item.id)}>{item.name}</ExternalLink>
              {#if item.opensAt && item.opensAt > clock.now}
                <p class="note">Opens {formatDayAndTime(item.opensAt)}</p>
              {:else if item.closesAt}
                <p class="note">{item.closesAt > clock.now ? 'Closes' : 'Closed'} {formatDayAndTime(item.closesAt)}</p>
              {/if}
            </div>
            {#if item.dueDate}
              <p class="due">{formatDayAndTime(item.dueDate)}<br /><span class="note">{formatRelative(item.dueDate, clock.now)}</span></p>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">No assignments.</p>
    {/each}
  {/snippet}
</ResourceView>

<style>
  .note:first-child {
    margin-bottom: 1rem;
  }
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
