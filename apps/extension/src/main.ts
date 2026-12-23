import { BRIGHTSPACE_ORIGIN, createClient, pages, type HttpResult, type Storage } from '@darkspace/core';
import { createGradescope, GRADESCOPE_ORIGIN } from '@darkspace/gradescope';
import { Dashboard } from '@darkspace/ui';
import { mount } from 'svelte';
import { brightspaceFetch } from './brightspaceFetch.ts';
import { GRADESCOPE_ACCESS, gradescopeFetch } from './gradescopeFetch.ts';
import type { RelayRequest, RelayResponse } from './relayMessage.ts';
import { createTransport } from './transport.ts';

/** Asks each open Brightspace tab in turn until one answers. */
async function relay(path: string): Promise<HttpResult | null> {
  const tabs = await chrome.tabs.query({ url: `${BRIGHTSPACE_ORIGIN}/d2l/*` });
  const request: RelayRequest = { type: 'brightspace-get', path };
  for (const { id } of tabs) {
    if (id === undefined) continue;
    try {
      const response = (await chrome.tabs.sendMessage(id, request)) as RelayResponse | undefined;
      if (response && 'result' in response) return response.result;
    } catch {
      // Opened before the extension was installed, so the relay isn't in it.
    }
  }
  return null;
}

const storage: Storage = {
  get: async (key) => (await chrome.storage.local.get(key))[key],
  set: (key, value) => chrome.storage.local.set({ [key]: value }),
  async clear(prefix) {
    if (prefix === undefined) return chrome.storage.local.clear();
    const keys = Object.keys(await chrome.storage.local.get(null));
    await chrome.storage.local.remove(keys.filter((key) => key.startsWith(prefix)));
  },
};

mount(Dashboard, {
  target: document.getElementById('app')!,
  props: {
    client: createClient({ get: createTransport(brightspaceFetch, relay), storage }),
    gradescope: createGradescope({ get: gradescopeFetch, storage }),
    platform: {
      signIn: () => void chrome.tabs.create({ url: pages.home() }),
      gradescope: {
        about: 'Uses the Gradescope login in this browser. Your browser will ask to allow access to gradescope.com.',
        allow: () => chrome.permissions.request(GRADESCOPE_ACCESS),
        signIn: () => void chrome.tabs.create({ url: `${GRADESCOPE_ORIGIN}/login` }),
        disconnect: async () => void (await chrome.permissions.remove(GRADESCOPE_ACCESS)),
      },
    },
  },
});
