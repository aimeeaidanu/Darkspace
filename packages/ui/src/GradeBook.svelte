<script lang="ts">
  import { groupGrades, type Course, type GradeGroup, type GradeItem, type Section, type Slot } from '@darkspace/core';
  import { useApp } from './context.ts';
  import { formatNumber, formatScore } from './format.ts';
  import NumberField from './NumberField.svelte';
  import Percent from './Percent.svelte';
  import ResourceView from './ResourceView.svelte';
  import { useResource } from './useResource.svelte.ts';
  import { weightText, type WhatIf } from './whatIf.svelte.ts';

  /** One course's grades under their categories. `open` shows the items from the start. `whatIf` makes them editable. */
  let { course, open, whatIf = null }: { course: Course; open: boolean; whatIf?: WhatIf | null } = $props();
  const { client } = useApp();

  const categories = useResource(() => client.gradeCategories(course.id));

  /** How full to draw the bar, from the category's own points. Null when it has none. */
  function filled(group: GradeGroup): number | null {
    const { points = null, maxPoints = null } = group.category ?? {};
    const section = whatIf?.section(group.category);
    const percent = section ? whatIf!.scoreOf(section) : points === null || !maxPoints ? null : (points / maxPoints) * 100;
    return percent === null ? null : Math.min(100, Math.max(0, percent));
  }
</script>

{#snippet scores(item: GradeItem | null, whole: Section | null = null)}
  {const section = $derived(whatIf?.section(item) ?? null)}
  {const target = $derived(section ?? whatIf?.slot(item) ?? null)}
  {#if item && whatIf && target}
    {@render fields(whatIf, item, section, target, whole)}
  {:else}
    {@render reported(item)}
  {/if}
{/snippet}

{#snippet fields(whatIf: WhatIf, item: GradeItem, section: Section | null, target: Slot | Section, whole: Section | null)}
  {const entered = $derived(whatIf.entered(target))}
  {const score = $derived(section ? whatIf.scoreOf(section) : target.score)}
  {const ignored = $derived(whole !== null && whatIf.entered(whole) !== null)}
  <span class={['cell', 'points', { mine: entered !== null && !ignored }]}>
    {#if entered !== null && item.maxPoints}
      {formatScore((entered / 100) * item.maxPoints, item.maxPoints)}
    {:else if section === null || Math.abs((score ?? 0) - (section.score ?? 0)) < 0.005}
      {formatScore(item.points, item.maxPoints)}
    {/if}
  </span>
  <span class="cell weight">
    {#if section}
      <NumberField
        label="Weight of {item.name}"
        value={whatIf.plan.weights[section.key] ?? null}
        fallback={weightText(section.weight)}
        known={section.weight !== null}
        onchange={(weight) => whatIf.setWeight(section, weight)}
      />
    {/if}
  </span>
  <span class={['cell', 'grade', { ignored }]}>
    <NumberField
      label="Grade for {item.name}{item.kind === 'category' ? ' overall' : ''}, in percent"
      value={entered}
      fallback={score !== null ? formatNumber(score) : (item.displayed ?? (ignored ? '–' : (whatIf.hint() ?? '?')))}
      known={score !== null}
      unit="%"
      onchange={(value) => whatIf.setScore(target, value)}
    />
  </span>
{/snippet}

{#snippet reported(item: GradeItem | null)}
  <span class="cell points">{formatScore(item?.points ?? null, item?.maxPoints ?? null)}</span>
  <span class={['cell', 'weight', { none: item?.maxWeighted === 0 }]}>
    {formatScore(item?.weighted ?? null, item?.maxWeighted ?? null)}
  </span>
  <span class="cell grade">
    {#if item}{item.displayed ?? '–'} <Percent grade={item.displayed ?? ''} />{/if}
  </span>
{/snippet}

{#snippet line(item: GradeItem, group: GradeGroup)}
  <li class="line"><span class="title">{item.name}</span>{@render scores(item, whatIf?.section(group.category))}</li>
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

<div class={{ adjusting: whatIf }}>
  <ResourceView resource={client.grades(course.id)} what="grades">
    {#snippet children(items)}
      {const book = $derived(groupGrades(items, categories.current.data ?? null))}
      {#if book.groups.length === 0}
        <p class="muted">No grades have been posted.</p>
      {:else}
        <div class="book">
          <p class="line labels note" aria-hidden="true">
            <span class="title"></span><span class="cell points">Points</span><span class="cell weight">Weight</span><span class="cell">Grade</span>
          </p>
          {#each book.groups as group, index (index)}
            {#if group.items.length > 0}
              <details {open}>
                <summary><div class="line head">{@render heading(group)}</div>{@render bar(group)}</summary>
                <ul>
                  {#each group.items as item, position (position)}
                    {@render line(item, group)}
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

  {#if whatIf}
    {const { result, sums, gap } = $derived(whatIf)}
    <div class="book more">
      {#each whatIf.plan.added as item, index (index)}
        {const name = $derived(item.name.trim() || 'added item')}
        <div class="lone">
          <div class="line head">
            <span class="title">
              <input
                value={item.name}
                oninput={(event) => whatIf.edit(index, { name: event.currentTarget.value })}
                maxlength="60"
                placeholder="Name, e.g. Final exam"
                aria-label="Name of added item {index + 1}"
              />
              <button class="remove" onclick={() => whatIf.remove(index)} aria-label="Remove {name}" title="Remove">×</button>
            </span>
            <span class="cell points"></span>
            <span class="cell weight">
              <NumberField label="Weight of {name}" value={item.weight} fallback="?" onchange={(weight) => whatIf.edit(index, { weight })} />
            </span>
            <span class="cell grade">
              <NumberField
                label="Grade for {name}, in percent"
                value={item.score}
                fallback={(item.weight && whatIf.hint()) || '?'}
                unit="%"
                onchange={(score) => whatIf.edit(index, { score })}
              />
            </span>
          </div>
        </div>
      {/each}
      <div class="line total">
        <span class="title"><button onclick={() => whatIf.add()}>Add an item</button></span>
        <span class="cell points note">{gap < 0 && result?.open.length ? 'Earned so far' : 'Total so far'}</span>
        <span class="cell weight">{formatNumber(sums.total)}</span>
        <span class="cell">{#if result && result.current !== null}{formatNumber(result.current)} %{/if}</span>
      </div>
      {#if gap > 0}
        <p class="warning">
          Weights add up to {formatNumber(sums.total)}, not 100. Is something missing?
        </p>
      {:else if gap < 0}
        <p class="note">
          Weights add up to {formatNumber(sums.total)}, so {formatNumber(-gap)} counts as extra credit.
        </p>
      {:else if !sums.percentages && whatIf.outline.sections.length > 0}
        <p class="note">
          Brightspace shows no weights, so this uses points. To use your syllabus weights, fill in all of them.
        </p>
      {/if}
      {#if whatIf.failed}<p class="note" role="alert">Couldn't save this. It will be gone when you close Darkspace.</p>{/if}
    </div>
  {/if}
</div>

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
  .more {
    margin-top: 0.6rem;
  }
  .mine {
    color: var(--accent);
  }
  .ignored {
    opacity: 0.45;
  }
  .title input {
    width: 100%;
    max-width: 22rem;
    padding: 0.2rem 0.5rem;
    font-weight: 400;
    background: var(--bg);
  }
  .remove {
    flex: none;
    padding: 0.2rem 0.5rem;
    border: 0;
    background: none;
    color: var(--muted);
  }
  .remove:hover {
    color: var(--accent);
  }
  .total {
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 680px) {
    /* The weight matters more than the points while adjusting. */
    .adjusting .line {
      grid-template-columns: minmax(0, 1fr) 5.2rem 6.8rem;
      gap: 0 0.6rem;
      padding-inline: 0.7rem;
    }
    .adjusting .weight {
      display: block;
    }
    .adjusting .points {
      display: none;
    }
    .line {
      grid-template-columns: minmax(0, 1fr) 6.5rem 4.5rem;
    }
    .weight {
      display: none;
    }
  }
</style>
