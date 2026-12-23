<script lang="ts">
  import { pages, type Course } from '@darkspace/core';
  import { mergeWork } from '@darkspace/gradescope';
  import { fromStore } from 'svelte/store';
  import { useApp } from './context.ts';
  import ExternalLink from './ExternalLink.svelte';
  import GradescopeStatus from './GradescopeStatus.svelte';
  import ResourceView from './ResourceView.svelte';
  import { useGradescope } from './useGradescope.svelte.ts';
  import WorkList from './WorkList.svelte';

  let { course }: { course: Course } = $props();
  const { client, clock } = useApp();
  const gradescope = useGradescope({ linkedTo: () => course.id });
  const fromGradescope = $derived(gradescope.entries.flatMap(({ store }) => store.current.data ?? []));
  const brightspace = $derived(fromStore(client.assignments(course.id)));
</script>

<p class="note">
  Quizzes and exams {gradescope.entries.length > 0 ? 'in Brightspace ' : ''}aren't included.
  <ExternalLink href={pages.quizzes(course.id)}>Open quizzes</ExternalLink>
</p>

<GradescopeStatus {gradescope} />
{#if gradescope.waiting}<p class="muted" role="status">Checking Gradescope…</p>{/if}

<ResourceView resource={client.assignments(course.id)} what="assignments">
  {#snippet children(assignments)}
    <WorkList
      items={mergeWork(assignments, fromGradescope, clock.now)}
      courseId={course.id}
      empty={gradescope.incomplete ? 'No Brightspace assignments.' : 'No assignments.'}
    />
  {/snippet}
</ResourceView>
{#if brightspace.current.data === undefined && fromGradescope.length > 0}
  <WorkList items={mergeWork([], fromGradescope, clock.now)} courseId={null} empty="" />
{/if}

<style>
  .note:first-child {
    margin-bottom: 1rem;
  }
</style>
