import { createClient, type Get, type Storage } from '@darkspace/core';
import { COURSE, createFixtures } from '@darkspace/core/fixtures';
import { createGradescope } from '@darkspace/gradescope';
import { createGradescopePages } from '@darkspace/gradescope/fixtures';
import { Dashboard } from '@darkspace/ui';
import { mount } from 'svelte';
import { writable } from 'svelte/store';

/*
 * The real dashboard on invented courses. Nothing is requested and nothing is saved: answers come from the test
 * fixtures, and storage lasts until the page is closed.
 */

const fixtures = createFixtures(Date.now());

// The fixtures carry hostile markup for the sanitizer tests. It's harmless here, but it reads as broken.
const robotics = fixtures.course[`${COURSE.robotics}/news/`] as { Id: number; Body: { Html: string } }[];
const schedule = robotics.find(({ Id }) => Id === 602);
if (schedule) {
  schedule.Body.Html =
    '<p>Demo order:</p><ul><li>Team Cog</li><li>Team Sprocket</li></ul><p>Five minutes each. The robot has to move.</p>';
}
const contents = fixtures.course[`${COURSE.robotics}/content/toc`] as { Modules: Module[] };
interface Module {
  Modules: Module[];
  Topics: { TopicId: number }[];
}
(function dropBadLinks(modules: Module[]) {
  for (const module of modules) {
    module.Topics = module.Topics.filter(({ TopicId }) => TopicId !== 706);
    dropBadLinks(module.Modules);
  }
})(contents.Modules);

const get: Get = async (path) => {
  const reply = (value: unknown) => ({ status: 200, body: JSON.stringify(value) });
  if (path === '/d2l/api/versions/') return reply(fixtures.versions);
  if (path.includes('/enrollments/')) {
    return reply({ PagingInfo: { Bookmark: '', HasMoreItems: false }, Items: fixtures.enrollments });
  }
  const key = path.replace(/^\/d2l\/api\/le\/[\d.]+\//, '');
  return key in fixtures.course ? reply(fixtures.course[key]) : { status: 404, body: '' };
};

const entries = new Map<string, unknown>();
const storage: Storage = {
  get: async (key) => structuredClone(entries.get(key)),
  set: async (key, value) => void entries.set(key, structuredClone(value)),
  clear: async (prefix = '') => {
    for (const key of [...entries.keys()]) if (key.startsWith(prefix)) entries.delete(key);
  },
};

const gradescopePages = createGradescopePages(Date.now());
const getGradescope: Get = async (path) =>
  path in gradescopePages ? { status: 200, body: gradescopePages[path]! } : { status: 404, body: '' };

const notice = writable<string | null>(null);
let hide: ReturnType<typeof setTimeout>;

mount(Dashboard, {
  target: document.getElementById('app')!,
  props: {
    client: createClient({ get, storage }),
    gradescope: createGradescope({ get: getGradescope, storage }),
    platform: {
      signIn: () => {},
      openExternal: () => {
        notice.set('In the real app, this opens the original page. These courses are made up, so there is nothing to open.');
        scrollTo({ top: 0, behavior: 'smooth' });
        clearTimeout(hide);
        hide = setTimeout(() => notice.set(null), 5000);
      },
      notice,
      gradescope: {
        about: 'Here it connects to a made-up account.',
        allow: async () => true,
        signIn: () => {},
        disconnect: async () => {},
      },
    },
  },
});
