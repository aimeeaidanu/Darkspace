<script lang="ts">
  import { pages, type Course } from '@darkspace/core';
  import ExternalLink from './ExternalLink.svelte';
  import FinalGrade from './FinalGrade.svelte';
  import Goal from './Goal.svelte';
  import GradeBook from './GradeBook.svelte';
  import { useWhatIf } from './whatIf.svelte.ts';

  let { course }: { course: Course } = $props();
  const whatIf = useWhatIf(() => course);
  /** Turns the grades below into fields. What was entered stays saved, but only shows in here. */
  let adjusting = $state(false);
</script>

<section class={['card', { adjusting }]} aria-label="Final grade">
  <div class="line">
    <FinalGrade {course} />
    <div class="actions">
      {#if adjusting && whatIf.changed}<button onclick={whatIf.startOver}>Start over</button>{/if}
      <button aria-pressed={adjusting} onclick={() => (adjusting = !adjusting)}>{adjusting ? 'Done' : 'What if?'}</button>
    </div>
  </div>
  {#if adjusting}<Goal {whatIf} />{/if}
</section>
<GradeBook {course} open whatIf={adjusting ? whatIf : null} />
<p class="note foot"><ExternalLink href={pages.grades(course.id)}>Open grades in Brightspace</ExternalLink></p>

<style>
  section {
    padding: 0.9rem 1.1rem;
    margin-bottom: 1.1rem;
  }
  .adjusting {
    border-color: var(--accent);
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
  }
  .actions {
    display: flex;
    gap: 0.5rem;
    margin-left: auto;
  }
  .foot {
    margin-top: 1.1rem;
  }
</style>
