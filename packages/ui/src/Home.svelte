<script lang="ts">
  import { groupDeadlines, groupByTerm, pages, upcomingDeadlines, type Course } from '@darkspace/core';
  import { untrack } from 'svelte';
  import { fromStore } from 'svelte/store';
  import { useApp } from './context.ts';
  import CourseCard from './CourseCard.svelte';
  import ExternalLink from './ExternalLink.svelte';
  import { explain, formatAgo, formatDayAndTime, formatTimeLeft } from './format.ts';
  import { courseHref } from './route.ts';

  let { current, past }: { current: Course[]; past: Course[] } = $props();
  const { client, clock, labelOf } = useApp();

  const DAY = 24 * 60 * 60 * 1000;
  let showPast = $state(false);

  const open = $derived(current.filter((course) => course.canAccess));
  const folders = $derived(open.map((course) => ({ course, store: fromStore(client.assignments(course.id)) })));

  $effect(() => {
    const resources = open.map((course) => client.assignments(course.id));
    untrack(() => resources.forEach((resource) => void resource.refresh()));
  });

  const deadlines = $derived(
    upcomingDeadlines(
      folders.map(({ course, store }) => ({ course, assignments: store.current.data ?? [] })),
      clock.now,
    ),
  );
  const groups = $derived(groupDeadlines(deadlines, clock.now));
  const waiting = $derived(folders.filter(({ store }) => !store.current.data && !store.current.error).length);
  const problems = $derived(
    folders.flatMap(({ course, store }) => {
      const { error, savedAt } = store.current;
      return error ? [{ course, error, savedAt }] : [];
    }),
  );
  /** 403 and 404 usually mean the instructor doesn't use the Assignments tool. */
  const unused = $derived(problems.filter(({ error }) => error.kind === 'forbidden' || error.kind === 'not-found'));
  // An expired session has its own banner.
  const failed = $derived(problems.filter((problem) => !unused.includes(problem) && problem.error.kind !== 'signed-out'));

  function dueThisWeek(course: Course): number | null {
    if (!folders.find((entry) => entry.course.id === course.id)?.store.current.data) return null;
    return deadlines.filter((item) => item.course.id === course.id && item.dueDate < clock.now + 7 * DAY).length;
  }
</script>

<section>
  <h1>Courses</h1>
  {#if current.length === 0}
    <p class="muted">You have no current courses.</p>
  {/if}
  <ul class="grid">
    {#each current as course (course.id)}
      <CourseCard {course} due={dueThisWeek(course)} />
    {/each}
  </ul>
  {#if past.length > 0}
    <button aria-expanded={showPast} onclick={() => (showPast = !showPast)}>
      {showPast ? 'Hide' : 'Show'} past courses ({past.length})
    </button>
    {#if showPast}
      {#each groupByTerm(past) as term (term.label)}
        <h2 class="term">{term.label}</h2>
        <ul class="grid">
          {#each term.courses as course (course.id)}<CourseCard {course} />{/each}
        </ul>
      {/each}
    {/if}
  {/if}
</section>

<section>
  <h1>Due next</h1>
  <p class="note intro">Assignments only. <strong>Quizzes and exams aren't included.</strong></p>

  {#if failed.length > 0}
    <div class="warning" role="status">
      <strong>Some deadlines may be missing.</strong>
      <ul>
        {#each failed as { course, error, savedAt } (course.id)}
          <li>
            {labelOf(course).short}: {explain(error, 'assignments')}
            {#if savedAt}Showing the copy from {formatAgo(savedAt, clock.now)}.{/if}
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#each groups as group (group.label)}
    <h2>{group.label}</h2>
    <ul class="rows">
      {#each group.deadlines as { course, assignment, dueDate } (`${course.id}:${assignment.id}`)}
        <li>
          <p class="what">
            <a class="code" href={courseHref(course.id, 'assignments')}>{labelOf(course).short}</a>
            <ExternalLink href={pages.assignment(course.id, assignment.id)}>{assignment.name}</ExternalLink>
          </p>
          <p class="when">
            <span class={{ urgent: dueDate - clock.now < DAY }}>{formatTimeLeft(dueDate, clock.now)}</span>
            <time class="note" datetime={new Date(dueDate).toISOString()}>{formatDayAndTime(dueDate)}</time>
          </p>
        </li>
      {/each}
    </ul>
  {/each}

  {#if waiting > 0}
    <p class="muted" role="status">Checking {waiting} {waiting === 1 ? 'course' : 'courses'}…</p>
  {:else if groups.length === 0}
    <p class="empty card">
      {#if open.length === 0}
        None of your courses are open.
      {:else if problems.length > 0}
        Nothing due in the courses that loaded.
      {:else}
        Nothing due.
      {/if}
    </p>
  {/if}

  {#if unused.length > 0}
    <p class="note">No assignments in {unused.map(({ course }) => labelOf(course).short).join(', ')}.</p>
  {/if}
</section>

<style>
  section {
    display: grid;
    gap: 1.1rem;
    justify-items: start;
  }
  section > :global(*) {
    justify-self: stretch;
  }
  section > button {
    justify-self: start;
  }
  section + section {
    margin-top: 2.75rem;
  }
  .grid {
    list-style: none;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(15.5rem, 1fr));
    gap: 1.1rem;
  }
  h2 {
    margin-top: 0.5rem;
  }
  .term {
    color: var(--muted);
  }
  .intro {
    margin-top: -0.6rem;
  }
  .warning ul {
    padding-left: 1.2rem;
  }
  .rows li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1.25rem;
  }
  .what {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .what .code {
    margin-right: 0.5rem;
    text-decoration: none;
  }
  .what > :global(a:last-child) {
    color: var(--ink);
    text-decoration: none;
  }
  .what > :global(a:hover) {
    text-decoration: underline;
  }
  .when {
    flex: none;
    text-align: right;
  }
  .when span {
    display: block;
    color: var(--due);
  }
  .when .urgent {
    color: var(--urgent);
  }
  .empty {
    padding: 1.4rem;
    color: var(--muted);
  }
  @media (max-width: 560px) {
    .rows li {
      flex-direction: column;
      align-items: flex-start;
      gap: 0.4rem;
    }
    .when {
      text-align: left;
    }
  }
</style>
