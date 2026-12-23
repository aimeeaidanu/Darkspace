<script lang="ts">
  import { countTopics, pages, type Module, type Topic } from '@darkspace/core';
  import Self from './ContentModule.svelte';
  import ExternalLink from './ExternalLink.svelte';

  let { module, courseId, open = false }: { module: Module; courseId: number; open?: boolean } = $props();
  const counts = $derived(countTopics(module));

  /** Web links go straight to their target; everything else opens in Brightspace's viewer. */
  function href(topic: Topic): string {
    const isWebLink = topic.kind === 'link' && /^https?:\/\//i.test(topic.url ?? '');
    return isWebLink ? topic.url! : pages.topic(courseId, topic.id);
  }
</script>

<details {open}>
  <summary>
    <span class="title">{module.title}</span>
    <span class="note">
      {counts.total}
      {counts.total === 1 ? 'topic' : 'topics'}{#if counts.unread > 0}, {counts.unread} unread{/if}
    </span>
  </summary>
  <ul>
    {#each module.topics as topic (topic.id)}
      <li class={{ unread: topic.unread }}>
        <ExternalLink href={href(topic)}>{topic.title}</ExternalLink>
        <span class="note">{topic.kind === 'link' ? 'Link' : topic.kind === 'file' ? 'File' : ''}{topic.unread ? ' · Unread' : ''}</span>
      </li>
    {/each}
    {#each module.modules as child, index (index)}
      <li><Self module={child} {courseId} /></li>
    {/each}
    {#if counts.total === 0 && module.modules.length === 0}<li class="muted">Empty</li>{/if}
  </ul>
</details>

<style>
  summary {
    cursor: pointer;
    padding: 0.35rem 0;
  }
  .title {
    font-weight: 600;
    margin-right: 0.5rem;
  }
  ul {
    list-style: none;
    padding: 0 0 0.35rem 1.1rem;
    margin-left: 0.3rem;
    border-left: 1px solid var(--line);
  }
  li {
    padding: 0.2rem 0;
    overflow-wrap: anywhere;
  }
  .unread {
    font-weight: 600;
  }
  .unread .note {
    font-weight: 400;
  }
</style>
