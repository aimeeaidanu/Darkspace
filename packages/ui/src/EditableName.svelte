<script lang="ts">
  import type { Course } from '@darkspace/core';
  import { useApp } from './context.ts';

  /** Shows what to call a course under its code, with a button to change it. */
  let { course }: { course: Course } = $props();
  const { client, labelOf } = useApp();
  const label = $derived(labelOf(course));

  let editing = $state(false);
  let draft = $state('');
  let failed = $state(false);

  function start() {
    draft = label.nickname ?? '';
    editing = true;
  }

  async function save() {
    if (!editing) return;
    editing = false;
    failed = false;
    if (draft.trim() === (label.nickname ?? '')) return;
    await client.names.rename(course.id, draft).catch(() => (failed = true));
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') void save();
    if (event.key === 'Escape') editing = false;
  }

  function focus(input: HTMLInputElement) {
    input.focus();
    input.select();
  }
</script>

{#if editing}
  <span class="edit">
    <input
      bind:value={draft}
      {onkeydown}
      onblur={save}
      {@attach focus}
      maxlength="60"
      placeholder={label.detail || label.code}
      aria-label="Your name for {label.code}"
    />
    <span class="note">Leave empty to reset.</span>
  </span>
{:else}
  <span class="name">
    <span class={{ given: label.nickname }}>{label.nickname ?? label.detail}</span>
    <button onclick={start} aria-label="Rename {label.short}" title="Rename">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M10.8 2.7 13.3 5.2 5.5 13H3v-2.5z M9.2 4.3l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
      </svg>
    </button>
  </span>
  {#if failed}<span class="note" role="alert">Couldn't save this name.</span>{/if}
{/if}

<style>
  .name {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  .given {
    color: var(--ink);
    font-weight: 600;
  }
  button {
    flex: none;
    position: relative;
    z-index: 1;
    display: inline-flex;
    padding: 0.3rem;
    border: 0;
    background: none;
    color: var(--muted);
  }
  button:hover {
    color: var(--accent);
    background: var(--raised);
  }
  .edit {
    position: relative;
    z-index: 1;
    display: grid;
    gap: 0.35rem;
  }
  input {
    width: 100%;
    max-width: 24rem;
    background: var(--bg);
  }
</style>
