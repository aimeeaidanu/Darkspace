<script lang="ts">
  import { formatNeeded, formatNumber } from './format.ts';
  import NumberField from './NumberField.svelte';
  import type { WhatIf } from './whatIf.svelte.ts';

  /** The grade the reader wants, and what it takes. */
  let { whatIf }: { whatIf: WhatIf } = $props();

  /** The usual cutoffs. Courses can differ, so each button says its own. */
  const GOALS = [
    { letter: 'A', percent: 93 },
    { letter: 'A-', percent: 90 },
    { letter: 'B+', percent: 87 },
    { letter: 'B', percent: 83 },
    { letter: 'B-', percent: 80 },
    { letter: 'C+', percent: 77 },
    { letter: 'C', percent: 73 },
    { letter: 'C-', percent: 70 },
    { letter: 'D', percent: 60 },
  ];
  const list = new Intl.ListFormat('en-US');

  const target = $derived(whatIf.plan.target);
  const result = $derived(whatIf.result);

  /** Whether 100% on everything open gets there. */
  const reachable = (goal: number) => (result?.best ?? 0) >= goal - 1e-6;
</script>

{#snippet answer(goal: number)}
  {const needed = $derived(whatIf.needed(goal))}
  {const open = $derived(result?.open ?? [])}
  {const only = $derived(open.length === 1 ? open[0]! : null)}
  {const where = $derived(
    only ? only.name : open.length <= 3 ? `each of ${list.format(open.map((part) => part.name))}` : `each of the ${open.length} open grades`,
  )}
  {#if !result}
    <p>Add an item below to start.</p>
  {:else if needed === null}
    <p>
      You'd finish with <strong>{formatNumber(result.best)}%</strong>, which {reachable(goal) ? 'reaches' : 'misses'}
      {formatNumber(goal)}%.
    </p>
  {:else if needed <= 1e-6}
    <p>You'll have <strong>{formatNumber(goal)}%</strong> even with 0% on {where}.</p>
  {:else}
    <p>
      You need <strong>{formatNeeded(needed)}%</strong> on {where}
      {#if only?.maxPoints && only.maxPoints !== 100}
        ({formatNeeded((needed / 100) * only.maxPoints)} of {formatNumber(only.maxPoints)} points)
      {/if}
      to finish with {formatNumber(goal)}%.
    </p>
    {#if !reachable(goal)}
      <p class="note">Out of reach. The most you can finish with is {formatNumber(result.best)}%.</p>
    {/if}
  {/if}
{/snippet}

<div class="goal">
  <div class="target">
    <span>I want to finish with</span>
    <NumberField label="Goal, in percent" value={target} unit="%" onchange={whatIf.setTarget} />
  </div>
  <div class="answer" role="status">
    {#if target === null}<p>Enter a goal.</p>{:else}{@render answer(target)}{/if}
  </div>
  {#if result}
    <ul aria-label="Common goals">
      {#each GOALS as { letter, percent } (letter)}
        <li>
          <button class={{ out: !reachable(percent) }} aria-pressed={target === percent} onclick={() => whatIf.setTarget(percent)}>
            <span>{letter} <span class="note">{percent}</span></span>
            <span class="note">{whatIf.hint(percent) ?? (reachable(percent) ? '✓' : '✗')}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .goal {
    display: grid;
    gap: 0.8rem;
    margin-top: 0.8rem;
    padding-top: 0.9rem;
    border-top: 1px solid var(--line);
  }
  .target {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.4rem 0.75rem;
  }
  .answer {
    overflow-wrap: anywhere;
  }
  strong {
    font-size: 1.5rem;
    line-height: 1.2;
    color: var(--accent);
  }
  ul {
    list-style: none;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(4.2rem, 1fr));
    gap: 0.35rem;
  }
  button {
    width: 100%;
    display: grid;
    padding: 0.3rem;
    text-align: center;
    white-space: nowrap;
  }
  button .note {
    font-size: 0.8rem;
  }
  .out {
    color: var(--muted);
    border-style: dashed;
  }
  button[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
</style>
