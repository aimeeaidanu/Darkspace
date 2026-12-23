<script lang="ts">
  import { pages, type Course } from '@darkspace/core';
  import Announcements from './Announcements.svelte';
  import Assignments from './Assignments.svelte';
  import Content from './Content.svelte';
  import { useApp } from './context.ts';
  import EditableName from './EditableName.svelte';
  import ExternalLink from './ExternalLink.svelte';
  import Grades from './Grades.svelte';
  import { courseHref, TABS, type Tab } from './route.ts';

  let { course, tab, siblings }: { course: Course; tab: Tab; siblings: Course[] } = $props();
  const { labelOf } = useApp();
  const views = { grades: Grades, assignments: Assignments, announcements: Announcements, content: Content };
  const View = $derived(views[tab]);
</script>

<nav class="courses" aria-label="Courses">
  {#each siblings as other (other.id)}
    <a href={courseHref(other.id, tab)} aria-current={other.id === course.id ? 'page' : undefined}>{labelOf(other).short}</a>
  {/each}
</nav>

<header>
  <h1 class="code">{labelOf(course).code}</h1>
  <EditableName {course} />
  <p class="note">
    {course.term?.label} · <ExternalLink href={pages.course(course.id)}>Open course in Brightspace</ExternalLink>
  </p>
</header>

{#if course.canAccess}
  <nav class="tabs" aria-label="Course sections">
    {#each TABS as name (name)}
      <a href={courseHref(course.id, name)} aria-current={name === tab ? 'page' : undefined}>{name}</a>
    {/each}
  </nav>
  {#key `${course.id}:${tab}`}
    <View {course} />
  {/key}
{:else}
  <p class="closed">This course isn't open.</p>
{/if}

<style>
  .courses {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 1.75rem;
  }
  .courses a {
    padding: 0.25rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    font-size: 0.86rem;
    color: var(--muted);
    text-decoration: none;
  }
  .courses a:hover {
    color: var(--ink);
    background: var(--raised);
  }
  .courses a[aria-current] {
    color: var(--accent);
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  header {
    display: grid;
    gap: 0.3rem;
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0 1.75rem;
    margin: 1.25rem 0 1.4rem;
    border-bottom: 1px solid var(--line);
  }
  .tabs a {
    padding: 0.5rem 0;
    margin-bottom: -1px;
    border-bottom: 2px solid transparent;
    color: var(--muted);
    text-decoration: none;
    text-transform: capitalize;
  }
  .tabs a:hover {
    color: var(--ink);
  }
  .tabs a[aria-current] {
    color: var(--ink);
    border-color: var(--accent);
  }
  .closed {
    margin-top: 1.5rem;
  }
</style>
