import { createClient, type HttpResult } from '@darkspace/core';
import { createGradescope } from '@darkspace/gradescope';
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

// Only asked for its pages while connected, so the login window's store isn't touched before that.
let gradescopeRestored: Promise<void> | null = null;
const gradescope = createGradescope({
  storage,
  async get(path) {
    await (gradescopeRestored ??= invoke<void>('gradescope_restore_session').catch(() => {}));
    return invoke<HttpResult>('gradescope_get', { path });
  },
});

const notice = writable<string | null>(null);
const report = (problem: string) => (error: unknown) => notice.set(`${problem} (${String(error)})`);

type SiteName = 'Brightspace' | 'Gradescope';

void listen<SiteName>('logged-in', ({ payload: site }) => {
  notice.set(null);
  void (site === 'Gradescope' ? gradescope : client).refreshActive({ force: true });
});

void listen<[SiteName, number | null]>('login-refused', ({ payload: [site, status] }) => {
  notice.set(
    `${site} refused the login${status ? ` (HTTP ${status})` : ''}. Close the login window and try again, or use the browser extension.`,
  );
});

void listen<SiteName>('login-stalled', ({ payload: site }) => {
  notice.set(`The login window can't reach ${site}. Check your connection, then close it and try again.`);
});

mount(Dashboard, {
  target: document.getElementById('app')!,
  props: {
    client,
    gradescope,
    platform: {
      notice,
      signIn: () => {
        notice.set(null);
        invoke('log_in').catch(report("The login window couldn't open."));
      },
      gradescope: {
        about:
          "Purdue's login doesn't work on gradescope.com, so you need a Gradescope password. If you don't have one, set it with “Forgot your password?” in the login window.",
        allow: async () => true,
        signIn: () => {
          notice.set(null);
          invoke('gradescope_log_in').catch(report("The login window couldn't open."));
        },
        disconnect: () => invoke('gradescope_log_out'),
      },
      signOut: () => invoke('log_out'),
      openExternal: (url) => void invoke('open_external', { url }).catch(report("That link couldn't be opened.")),
    },
  },
});
