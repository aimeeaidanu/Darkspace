<script lang="ts">
  import type { Course } from '@darkspace/core';
  import { useApp } from './context.ts';
  import GradescopeConnect from './GradescopeConnect.svelte';
  import GradescopeStatus from './GradescopeStatus.svelte';
  import { useGradescope } from './useGradescope.svelte.ts';

  let { courses }: { courses: Course[] } = $props();
  const { gradescope, platform, labelOf } = useApp();
  const view = useGradescope();
  let problem = $state('');

  function optionLabel(course: Course): string {
    const { short, detail } = labelOf(course);
    return detail && !short.includes(detail) ? `${short} · ${detail}` : short;
  }

  async function link(courseId: string, value: string) {
    problem = '';
    await gradescope.link(courseId, value ? Number(value) : null).catch(() => (problem = "Couldn't save this link."));
  }

  async function disconnect() {
    problem = '';
    const results = await Promise.allSettled([gradescope.disconnect(), platform.gradescope.disconnect()]);
    if (results.some(({ status }) => status === 'rejected')) {
      problem = "Gradescope is off, but some of its data couldn't be deleted. Restart Darkspace, then use the button below.";
    }
  }
</script>

{#if view.connected}
  <GradescopeStatus gradescope={view} />
  {#if view.waiting}<p class="muted" role="status">Checking Gradescope…</p>{/if}
  {#if view.entries.length > 0}
    <p class="note">
      Link each Gradescope course to its Brightspace course. Its work then appears under that course's Assignments, and
      assignments with the same name are shown once. Until then, you only see its upcoming deadlines on the dashboard.
    </p>
    <ul class="rows">
      {#each view.entries as { course, link: linked } (course.id)}
        <li>
          <label for="link-{course.id}"><span class="code">{course.name}</span> <span class="note">{course.detail}</span></label>
          <select id="link-{course.id}" value={linked ?? ''} onchange={(event) => link(course.id, event.currentTarget.value)}>
            <option value="">Not linked</option>
            {#each courses as option (option.id)}
              <option value={option.id}>{optionLabel(option)}</option>
            {/each}
          </select>
        </li>
      {/each}
    </ul>
  {/if}
  <button onclick={disconnect}>Disconnect Gradescope</button>
  <p class="note">Disconnecting deletes the Gradescope data and links saved here.</p>
{:else}
  <p class="note">
    Adds deadlines, submission status and scores from your latest Gradescope term. Read-only. {platform.gradescope.about}
  </p>
  <GradescopeConnect label="Connect Gradescope" />
{/if}
{#if problem}<p class="note" role="alert">{problem}</p>{/if}

<style>
  .rows {
    width: 100%;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
  }
  label {
    flex: 1 1 14rem;
    overflow-wrap: anywhere;
  }
  select {
    max-width: 100%;
  }
</style>
