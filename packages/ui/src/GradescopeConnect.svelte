<script lang="ts">
  import { useApp } from './context.ts';

  /** Connects, or signs in again when already connected. */
  let { label }: { label: string } = $props();
  const { gradescope, platform } = useApp();
  let busy = $state(false);
  let problem = $state('');

  async function connect() {
    problem = '';
    busy = true;
    try {
      // First, because browsers only show the permission prompt straight after a click.
      if (!(await platform.gradescope.allow())) problem = 'Not connected: access to gradescope.com was declined.';
      else if (!(await gradescope.connect())) platform.gradescope.signIn();
    } catch {
      problem = "Couldn't connect. Try again.";
    }
    busy = false;
  }
</script>

<button class="primary" onclick={connect} disabled={busy}>{label}</button>
{#if problem}<p class="note" role="alert">{problem}</p>{/if}
