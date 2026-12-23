<script lang="ts">
  import type { Course } from '@darkspace/core';
  import { useApp } from './context.ts';
  import FinalGrade from './FinalGrade.svelte';
  import GradeBook from './GradeBook.svelte';
  import Percent from './Percent.svelte';
  import { courseHref } from './route.ts';
  import { useResource } from './useResource.svelte.ts';

  /** One course on the Grades page: its grades on one line, and the details on demand. */
  let { course }: { course: Course } = $props();
  const { client, labelOf } = useApp();
  const label = $derived(labelOf(course));

  let open = $state(false);
  const grades = useResource(() => client.grades(course.id));

  const categories = $derived((grades.current.data ?? []).filter((item) => item.kind === 'category' && item.displayed));
  /** Said on the line itself, so a problem shows without opening the course. */
  const status = $derived.by(() => {
    const { data, error } = grades.current;
    if (!error) return data === undefined ? 'Loading…' : data.length === 0 ? 'No grades yet' : '';
    if (error.kind === 'signed-out') return '';
    if (data) return 'Not up to date';
    return error.kind === 'forbidden' || error.kind === 'not-found' ? 'No grades' : "Couldn't load grades";
  });
</script>

<li>
  <details bind:open>
    <summary>
      <div class="line">
        <h2>
          <span class="code">{label.code}</span>
          <span class={{ plain: !label.nickname }}>{label.nickname ?? label.detail}</span>
        </h2>
        <FinalGrade {course} quiet />
      </div>
      {#if categories.length > 0 || status}
        <p class="glance">
          {#each categories as item, index (index)}<span>{item.name} <strong>{item.displayed}</strong> <Percent grade={item.displayed ?? ''} /></span>{/each}
          {#if status}<span>{status}</span>{/if}
        </p>
      {/if}
    </summary>
    {#if open}
      <div class="details">
        <GradeBook {course} open={false} />
        <p class="note"><a href={courseHref(course.id)}>Open course</a></p>
      </div>
    {/if}
  </details>
</li>

<style>
  :global(.rows) > li {
    padding: 0;
  }
  summary {
    list-style: none;
    padding: 0.95rem 1.25rem;
    border-radius: var(--radius);
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary:hover {
    background: var(--raised);
  }
  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    min-height: 2rem;
  }
  h2 {
    overflow-wrap: anywhere;
  }
  h2::before {
    content: '▸';
    display: inline-block;
    margin-right: 0.6rem;
    color: var(--muted);
    font-size: 0.9rem;
  }
  details[open] h2::before {
    rotate: 90deg;
  }
  .code {
    margin-right: 0.4rem;
  }
  .plain {
    font-weight: 400;
    color: var(--muted);
  }
  .glance {
    display: flex;
    flex-wrap: wrap;
    gap: 0.15rem 1.4rem;
    margin-top: 0.3rem;
    padding-left: 1.4rem;
    font-size: 0.86rem;
    color: var(--muted);
  }
  .glance strong {
    color: var(--ink);
  }
  .details {
    display: grid;
    gap: 0.9rem;
    padding: 0.4rem 1.25rem 1.1rem;
  }
</style>
