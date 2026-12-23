<script lang="ts">
  import { useApp } from './context.ts';
  import { explainGradescope, formatAgo } from './format.ts';
  import GradescopeConnect from './GradescopeConnect.svelte';
  import type { GradescopeView } from './useGradescope.svelte.ts';

  /** Says what's missing from Gradescope, and why. Shows nothing when all is well. */
  let { gradescope }: { gradescope: GradescopeView } = $props();
  const { clock } = useApp();
  const signedOut = $derived(gradescope.problems.find(({ error }) => error.kind === 'signed-out'));
</script>

{#snippet copy(savedAt: number | null)}
  {#if savedAt}Showing the copy from {formatAgo(savedAt, clock.now)}.{/if}
{/snippet}

{#if gradescope.connected && signedOut}
  <div class="warning" role="status">
    <p>
      <strong>{explainGradescope(signedOut.error)}</strong> Its deadlines may be missing or out of date.
      {@render copy(signedOut.savedAt)}
    </p>
    <GradescopeConnect label="Sign in to Gradescope" />
  </div>
{:else if gradescope.problems.length > 0}
  <div class="warning" role="status">
    <div>
      <strong>Some Gradescope deadlines may be missing.</strong>
      <ul>
        {#each gradescope.problems as { course, error, savedAt } (course?.id)}
          <li>{course?.name ?? 'Your courses'}: {explainGradescope(error)} {@render copy(savedAt)}</li>
        {/each}
      </ul>
    </div>
  </div>
{/if}

<style>
  .warning {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1rem;
    margin-bottom: 1rem;
  }
  p {
    flex: 1 1 18rem;
  }
  ul {
    padding-left: 1.2rem;
  }
</style>
