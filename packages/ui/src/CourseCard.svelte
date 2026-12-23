<script lang="ts">
  import { pages, type Course } from '@darkspace/core';
  import { useApp } from './context.ts';
  import EditableName from './EditableName.svelte';
  import ExternalLink from './ExternalLink.svelte';
  import { courseHref } from './route.ts';

  /** `due` is how many deadlines fall in the next 7 days, or null when that isn't known. */
  let { course, due = null }: { course: Course; due?: number | null } = $props();
  const { labelOf } = useApp();
</script>

<li class="card">
  <!-- The link stretches over the card; the rename and quiz controls sit above it. -->
  <a class="code" href={courseHref(course.id)}>{labelOf(course).code}</a>
  <EditableName {course} />
  <p class="foot note">
    {#if course.canAccess}
      <span class={{ due }}>{due === null ? '' : due === 0 ? 'Nothing this week' : `${due} due this week`}</span>
      <span class="quizzes"><ExternalLink href={pages.quizzes(course.id)}>Quizzes ↗</ExternalLink></span>
    {:else}
      Not open
    {/if}
  </p>
</li>

<style>
  li {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-height: 9rem;
    padding: 1.25rem 1.4rem 1rem;
  }
  li:hover {
    border-color: var(--accent);
  }
  .code {
    text-decoration: none;
  }
  .code::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: var(--radius);
  }
  .code:focus-visible {
    outline: none;
  }
  .code:focus-visible::after {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .foot {
    margin-top: auto;
    padding-top: 0.6rem;
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .due {
    color: var(--due);
  }
  .quizzes {
    white-space: nowrap;
    position: relative;
    z-index: 1;
  }
  .quizzes > :global(a) {
    color: var(--muted);
  }
  .quizzes > :global(a:hover) {
    color: var(--accent);
  }
</style>
