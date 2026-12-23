<script lang="ts">
  import type { Route } from './route.ts';

  let { route, status, busy, onrefresh }: { route: Route; status: string; busy: boolean; onrefresh: () => void } = $props();

  const links = [
    { view: 'home', href: '#/', label: 'Dashboard' },
    { view: 'grades', href: '#/grades', label: 'Grades' },
    { view: 'settings', href: '#/settings', label: 'Settings' },
  ];
</script>

<header>
  <nav aria-label="Main">
    <span class="brand">Darkspace</span>
    {#each links as { view, href, label } (view)}
      <a {href} aria-current={route.view === view ? 'page' : undefined}>{label}</a>
    {/each}
  </nav>
  <div>
    <p class="note" role="status">{status}</p>
    <button onclick={onrefresh} disabled={busy}>Refresh</button>
  </div>
</header>

<style>
  header {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem 1rem;
    padding: 0.7rem clamp(1rem, 4vw, 3.5rem);
    background: var(--bg);
    border-bottom: 1px solid var(--line);
  }
  nav,
  div {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }
  div {
    gap: 0.9rem;
  }
  .brand {
    margin-right: 0.9rem;
    font-weight: 700;
  }
  a {
    padding: 0.4rem 0.9rem;
    border-radius: 7px;
    color: var(--ink);
    text-decoration: none;
  }
  a:hover {
    background: var(--raised);
  }
  a[aria-current] {
    background: var(--surface);
    color: var(--accent);
    font-weight: 600;
  }
  @media (max-width: 760px) {
    .brand {
      display: none;
    }
  }
</style>
