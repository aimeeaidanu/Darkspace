<script lang="ts">
  import type { Course } from '@darkspace/core';
  import ContentModule from './ContentModule.svelte';
  import { useApp } from './context.ts';
  import ResourceView from './ResourceView.svelte';

  let { course }: { course: Course } = $props();
  const { client } = useApp();
</script>

<ResourceView resource={client.content(course.id)} what="content">
  {#snippet children(modules)}
    {#if modules.length === 0}
      <p class="muted">No content.</p>
    {:else}
      <p class="note">Files open in Brightspace.</p>
      <div class="card">
        {#each modules as module, index (index)}
          <ContentModule {module} courseId={course.id} open={modules.length <= 3} />
        {/each}
      </div>
    {/if}
  {/snippet}
</ResourceView>

<style>
  .card {
    margin-top: 0.75rem;
    padding: 0.5rem 1rem;
  }
</style>
