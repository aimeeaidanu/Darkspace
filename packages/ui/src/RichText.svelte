<script lang="ts">
  import { useApp } from './context.ts';
  import { sanitize } from './sanitize.ts';

  let { html }: { html: string } = $props();
  const { platform } = useApp();

  // The only place course HTML reaches the page. Never use {@html} for it.
  function render(node: HTMLElement) {
    node.replaceChildren(sanitize(html));

    const open = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (!link || !platform.openExternal) return;
      event.preventDefault();
      // sanitize() already limited href to http(s).
      if (link.hasAttribute('href')) platform.openExternal(link.href);
    };
    node.addEventListener('click', open);
    return () => node.removeEventListener('click', open);
  }
</script>

<div class="rich" {@attach render}></div>

<style>
  .rich {
    /* Long reading is easier in a proportional font. */
    font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
    overflow-wrap: anywhere;
    max-width: 68ch;
  }
  .rich :global(:is(p, ul, ol, table, blockquote, pre)) {
    margin: 0 0 0.75em;
  }
  .rich :global(:is(h1, h2, h3, h4, h5, h6)) {
    font-size: 1rem;
    margin: 0.2em 0 0.4em;
  }
  .rich :global(:is(th, td)) {
    border: 1px solid var(--line);
    padding: 0.25rem 0.5rem;
  }
  .rich :global(:is(table, pre)) {
    display: block;
    overflow-x: auto;
  }
</style>
