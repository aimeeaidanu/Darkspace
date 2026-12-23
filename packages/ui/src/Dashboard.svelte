<script lang="ts">
  import { courseLabels, currentCourses, pastCourses, type Client } from '@darkspace/core';
  import type { Gradescope } from '@darkspace/gradescope';
  import { onMount } from 'svelte';
  import { fromStore, readable } from 'svelte/store';
  import AllGrades from './AllGrades.svelte';
  import { Clock } from './clock.svelte.ts';
  import { provideApp, type Platform } from './context.ts';
  import CoursePage from './CoursePage.svelte';
  import { explain, formatAgo } from './format.ts';
  import Home from './Home.svelte';
  import { parseRoute } from './route.ts';
  import Settings from './Settings.svelte';
  import TopBar from './TopBar.svelte';

  // None of these change while the app is open.
  const { client, gradescope, platform }: { client: Client; gradescope: Gradescope; platform: Platform } = $props();
  const clock = new Clock();
  // svelte-ignore state_referenced_locally
  const session = fromStore(client.session);
  // svelte-ignore state_referenced_locally
  const notice = fromStore(platform.notice ?? readable(null));
  let resource = $state.raw(currentResource());
  const courseList = $derived(fromStore(resource));
  const { data, error, savedAt, loading } = $derived(courseList.current);

  const courses = $derived(data?.courses ?? []);
  // svelte-ignore state_referenced_locally
  const names = fromStore(client.names);
  const labels = $derived(courseLabels(courses, names.current));
  // svelte-ignore state_referenced_locally
  provideApp({
    client,
    gradescope,
    platform,
    clock,
    labelOf: (course) => labels.get(course.id) ?? courseLabels([course], names.current).get(course.id)!,
  });

  let route = $state(parseRoute(location.hash));
  let refreshing = $state(false);
  let cleared = $state(false);
  let clearProblem = $state(false);

  const current = $derived(currentCourses(courses, clock.now));
  const past = $derived(pastCourses(courses, clock.now));
  const course = $derived.by(() => {
    const selected = route;
    return selected.view === 'course' ? [...current, ...past].find(({ id }) => id === selected.courseId) : undefined;
  });

  function currentResource() {
    return client.courses();
  }

  onMount(() => {
    void resource.refresh();
    return clock.start();
  });

  async function refresh() {
    refreshing = true;
    await Promise.all([client.refreshActive({ force: true }), gradescope.refreshActive({ force: true })]);
    refreshing = false;
  }

  /** Coming back to the window is when a login elsewhere has usually just finished. */
  function onReturn() {
    clock.now = Date.now();
    if (document.visibilityState !== 'visible' || cleared) return;
    void client.refreshActive();
    void gradescope.refreshActive();
  }

  async function clearSavedData() {
    cleared = true;
    clearProblem = false;
    // Always do both, and never claim data is gone when it might not be.
    const fails = (step: Promise<void> | undefined) => (step ?? Promise.resolve()).then(() => false, () => true);
    const results = [
      await fails(client.clear()),
      await fails(gradescope.disconnect()),
      await fails(platform.gradescope.disconnect()),
      await fails(platform.signOut?.()),
    ];
    clearProblem = results.includes(true);
  }

  function startAgain() {
    location.hash = '#/';
    resource = currentResource();
    cleared = false;
    void resource.refresh();
  }
</script>

<svelte:window onhashchange={() => (route = parseRoute(location.hash))} onfocus={onReturn} />
<svelte:document onvisibilitychange={onReturn} />

{#snippet noticeBox()}
  {#if notice.current}<p class="warning session" role="alert">{notice.current}</p>{/if}
{/snippet}

{#if cleared}
  <main class="panel">
    {#if clearProblem}
      <h1>Some data couldn't be deleted</h1>
      <p>Restart Darkspace and try again.</p>
    {:else if platform.signOut}
      <h1>You're logged out</h1>
    {:else}
      <h1>Saved data deleted</h1>
      <p>You may still be logged in to Brightspace.</p>
    {/if}
    <button class="primary" onclick={startAgain}>{platform.signOut ? 'Start again' : 'Load courses again'}</button>
  </main>
{:else if data === undefined}
  <main class="panel">
    {@render noticeBox()}
    <h1>Darkspace</h1>
    {#if session.current === 'signed-out'}
      <p>Log in to see your courses.</p>
      <button class="primary" onclick={() => platform.signIn()}>Log in to Brightspace</button>
    {:else if error}
      <p role="alert">{explain(error, 'your courses')}</p>
      <button class="primary" onclick={refresh} disabled={loading}>Try again</button>
    {:else}
      <p class="muted" role="status">Loading your courses…</p>
    {/if}
  </main>
{:else}
  <TopBar
    {route}
    busy={refreshing}
    onrefresh={refresh}
    status={refreshing || loading ? 'Refreshing…' : savedAt ? `Updated ${formatAgo(savedAt, clock.now)}` : ''}
  />
  <main>
    {@render noticeBox()}
    {#if session.current === 'signed-out'}
      <div class="warning session" role="alert">
        <p><strong>Your session expired.</strong> Showing saved data.</p>
        <button class="primary" onclick={() => platform.signIn()}>Log in again</button>
      </div>
    {:else if error}
      <p class="warning session" role="status">{explain(error, 'your courses')} Showing saved data.</p>
    {:else if data.incomplete}
      <p class="warning session" role="status">Some courses may be missing. Try refreshing.</p>
    {/if}

    {#key route}
      <svelte:boundary>
        {#if route.view === 'home'}
          <Home {current} {past} />
        {:else if route.view === 'grades'}
          <AllGrades {current} {past} />
        {:else if route.view === 'settings'}
          <Settings courses={[...current, ...past]} onclear={clearSavedData} />
        {:else if route.view === 'course' && course}
          <CoursePage {course} tab={route.tab} siblings={current.includes(course) ? current : past} />
        {:else}
          <h1>Course not found</h1>
          <p><a href="#/">Go to the dashboard</a></p>
        {/if}
        {#snippet failed()}
          <h1>This page couldn't be shown</h1>
          <p>Other pages should still work.</p>
        {/snippet}
      </svelte:boundary>
    {/key}
  </main>
{/if}

<style>
  main:not(.panel) {
    width: 100%;
    max-width: 1240px;
    margin: 0 auto;
    padding: 2.5rem clamp(1rem, 4vw, 3.5rem) 5rem;
  }
  .panel {
    max-width: 34rem;
    margin: 18vh auto 0;
    padding: 0 1.5rem;
    display: grid;
    gap: 1rem;
    justify-items: start;
  }
  .session {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1.5rem;
  }
  .session button {
    flex: none;
  }
</style>
