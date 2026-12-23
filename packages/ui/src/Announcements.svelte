<script lang="ts">
  import { pages, type Course } from '@darkspace/core';
  import { useApp } from './context.ts';
  import ExternalLink from './ExternalLink.svelte';
  import { formatDay } from './format.ts';
  import ResourceView from './ResourceView.svelte';
  import RichText from './RichText.svelte';

  let { course }: { course: Course } = $props();
  const { client } = useApp();
</script>

<ResourceView resource={client.announcements(course.id)} what="announcements">
  {#snippet children(announcements)}
    {#each announcements as item, index (item.id)}
      <details class="card" open={index === 0}>
        <summary>
          <h2>{item.title}</h2>
          {#if item.date}<time datetime={new Date(item.date).toISOString()}>{formatDay(item.date)}</time>{/if}
        </summary>
        <div class="body">
          {#if item.html}<RichText html={item.html} />{:else}<p class="plain">{item.text}</p>{/if}
          <p class="note">
            <ExternalLink href={pages.announcement(course.id, item.id)}>Open in Brightspace</ExternalLink>
          </p>
        </div>
      </details>
    {:else}
      <p class="muted">No announcements.</p>
    {/each}
  {/snippet}
</ResourceView>

<style>
  details + :global(details) {
    margin-top: 0.75rem;
  }
  summary {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    padding: 0.85rem 1.25rem;
    cursor: pointer;
  }
  summary h2 {
    overflow-wrap: anywhere;
  }
  time {
    flex: none;
    font-size: 0.87rem;
    color: var(--muted);
  }
  .body {
    padding: 0.25rem 1.25rem 1rem;
  }
  .plain {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    margin-bottom: 0.75em;
  }
</style>
