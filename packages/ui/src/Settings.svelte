<script lang="ts">
  import type { Course } from '@darkspace/core';
  import { useApp } from './context.ts';
  import EditableName from './EditableName.svelte';
  import GradescopeSettings from './GradescopeSettings.svelte';

  let { courses, onclear }: { courses: Course[]; onclear: () => void } = $props();
  const { platform, labelOf } = useApp();
</script>

<h1>Settings</h1>

<section>
  <h2>Course names</h2>
  <p class="note">Only you see these.</p>
  <ul class="rows">
    {#each courses as course (course.id)}
      <li><span class="code">{labelOf(course).code}</span><EditableName {course} /></li>
    {/each}
  </ul>
</section>

<section>
  <h2>Gradescope</h2>
  <GradescopeSettings {courses} />
</section>

<section>
  <h2>Saved data</h2>
  <p class="note">
    {platform.signOut
      ? 'Your grades, course names and what-if grades are saved on this computer, unencrypted. Logging out deletes them and disconnects Gradescope.'
      : 'Your grades, course names and what-if grades are saved in this browser, unencrypted. Deleting them also disconnects Gradescope.'}
  </p>
  <button onclick={onclear}>{platform.signOut ? 'Log out' : 'Delete saved data'}</button>
</section>

<style>
  section {
    display: grid;
    gap: 0.8rem;
    justify-items: start;
    margin-top: 1.75rem;
  }
  .rows {
    width: 100%;
  }
  li {
    display: grid;
    grid-template-columns: 9rem minmax(0, 1fr);
    align-items: baseline;
    gap: 0.25rem 1rem;
  }
  @media (max-width: 560px) {
    li {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
