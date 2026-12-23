import type { Resource, Snapshot } from '@darkspace/core';
import { untrack } from 'svelte';
import { fromStore } from 'svelte/store';

/** Follows a resource while the component is on screen, and refreshes it on arrival. */
export function useResource<T>(get: () => Resource<T>): { readonly current: Snapshot<T> } {
  const store = $derived(fromStore(get()));
  $effect(() => {
    const resource = get();
    untrack(() => void resource.refresh());
  });
  return {
    get current() {
      return store.current;
    },
  };
}
