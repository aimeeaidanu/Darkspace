<script lang="ts">
  import { groupGrades, type Course, type GradeGroup, type GradeItem } from '@darkspace/core';
  import { useApp } from './context.ts';
  import { formatScore } from './format.ts';
  import Percent from './Percent.svelte';
  import ResourceView from './ResourceView.svelte';
  import { useResource } from './useResource.svelte.ts';

  /** One course's grades under their categories. `open` shows the items from the start. */
  let { course, open }: { course: Course; open: boolean } = $props();
  const { client } = useApp();

  const categories = useResource(() => client.gradeCategories(course.id));

  /** How full to draw the bar, from the category's own points. Null when it has none. */
  function filled(group: GradeGroup): number | null {
    const { points = null, maxPoints = null } = group.category ?? {};
    if (points === null || !maxPoints) return null;
    return Math.min(100, Math.max(0, (points / maxPoints) * 100));
  }
</script>

{#snippet scores(item: GradeItem | null)}
  <span class="cell">{formatScore(item?.points ?? null, item?.maxPoints ?? null)}</span>
  <span class={['cell', 'weight', { none: item?.maxWeighted === 0 }]}>
    {formatScore(item?.weighted ?? null, item?.maxWeighted ?? null)}
  </span>
  <span class="cell grade">
    {#if item}{item.displayed ?? '–'} <Percent grade={item.displayed ?? ''} />{/if}
  </span>
{/snippet}

{#snippet heading(group: GradeGroup)}
  <span class="title">
    <span>{group.name}</span>
    {#if group.items.length > 0}<span class="note">{group.items.length}</span>{/if}
  </span>
  {@render scores(group.category)}
{/snippet}

{#snippet bar(group: GradeGroup)}
  {const width = $derived(filled(group))}
  {#if width !== null}<div class="bar" aria-hidden="true"><div style:width="{width}%"></div></div>{/if}
{/snippet}

<ResourceView resource={client.grades(course.id)} what="grades">
  {#snippet children(items)}
    {const book = $derived(groupGrades(items, categories.current.data ?? null))}
    {#if book.groups.length === 0}
      <p class="muted">No grades have been posted.</p>
    {:else}
      <div class="book">
        <p class="line labels note" aria-hidden="true">
          <span class="title"></span><span class="cell">Points</span><span class="cell weight">Weight</span><span class="cell">Grade</span>
        </p>
        {#each book.groups as group, index (index)}
          {#if group.items.length > 0}
            <details {open}>
              <summary><div class="line head">{@render heading(group)}</div>{@render bar(group)}</summary>
              <ul>
                {#each group.items as item, position (position)}
                  <li class="line"><span class="title">{item.name}</span>{@render scores(item)}</li>
                {/each}
              </ul>
            </details>
          {:else}
            <div class="lone"><div class="line head">{@render heading(group)}</div>{@render bar(group)}</div>
          {/if}
        {/each}
      </div>
      {#if book.guessed}
        <p class="note guessed">Grouped by name, so some items may be misplaced.</p>
      {/if}
    {/if}
  {/snippet}
</ResourceView>

<style>
  .book {
    display: grid;
    gap: 0.6rem;
  }
  .line {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 8.5rem 8.5rem 10rem;
    gap: 0 1rem;
    align-items: baseline;
    padding: 0 1.1rem;
  }
  .cell {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .title {
    overflow-wrap: anywhere;
  }
  details,
  .lone {
    border: 1px solid var(--line);
    border-radius: 8px;
    overflow: hidden;
  }
  summary {
    list-style: none;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary:hover {
    background: var(--raised);
  }
  .head {
    padding-block: 0.7rem 0.6rem;
    font-weight: 600;
  }
  .head .title {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
  }
  summary .title::before {
    content: '▸';
    color: var(--muted);
    transition: rotate 0.12s;
  }
  details[open] summary .title::before {
    rotate: 90deg;
  }
  .title .note {
    font-weight: 400;
  }
  .head .grade {
    color: var(--accent);
  }
  .bar {
    height: 3px;
    background: var(--line);
  }
  .bar div {
    height: 100%;
    background: var(--accent);
  }
  ul {
    list-style: none;
    padding: 0.35rem 0;
    background: var(--bg);
  }
  li {
    padding-block: 0.32rem;
  }
  li .title {
    padding-left: 1.4rem;
  }
  li .weight,
  .none {
    color: var(--muted);
  }
  .guessed {
    margin-top: 0.75rem;
  }
  @media (max-width: 680px) {
    .line {
      grid-template-columns: minmax(0, 1fr) 6.5rem 4.5rem;
    }
    .weight {
      display: none;
    }
  }
</style>
