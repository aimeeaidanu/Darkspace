import { createClient, type HttpResult } from '@darkspace/core';
import { Dashboard } from '@darkspace/ui';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { mount } from 'svelte';
import { writable } from 'svelte/store';
import { storage } from './storage.ts';

// Requests wait for this; the cached copy on screen doesn't.
const restored = invoke('restore_session').catch(() => {});

const client = createClient({
  storage,
  async get(path) {
    await restored;
    return invoke<HttpResult>('api_get', { path });
  },
});

const notice = writable<string | null>(null);
const report = (problem: string) => (error: unknown) => notice.set(`${problem} (${String(error)})`);

void listen('logged-in', () => {
  notice.set(null);
  void client.refreshActive({ force: true });
});

void listen<number | null>('login-refused', ({ payload: status }) => {
  notice.set(
    `Brightspace refused the login${status ? ` (HTTP ${status})` : ''}. Close the login window and try again, or use the browser extension.`,
  );
});

mount(Dashboard, {
  target: document.getElementById('app')!,
  props: {
    client,
    platform: {
      notice,
      signIn: () => {
        notice.set(null);
        invoke('log_in').catch(report("The login window couldn't open."));
      },
      signOut: () => invoke('log_out'),
      openExternal: (url) => void invoke('open_external', { url }).catch(report("That link couldn't be opened.")),
    },
  },
});
