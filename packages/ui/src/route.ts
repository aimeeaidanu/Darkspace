export const TABS = ['grades', 'assignments', 'announcements', 'content'] as const;
export type Tab = (typeof TABS)[number];
export type Route = { view: 'home' | 'grades' | 'settings' } | { view: 'course'; courseId: number; tab: Tab };

export function parseRoute(hash: string): Route {
  if (hash === '#/grades') return { view: 'grades' };
  if (hash === '#/settings') return { view: 'settings' };
  const match = /^#\/course\/(\d+)(?:\/(\w+))?$/.exec(hash);
  if (!match) return { view: 'home' };
  const tab = TABS.find((name) => name === match[2]) ?? 'grades';
  return { view: 'course', courseId: Number(match[1]), tab };
}

export const courseHref = (courseId: number, tab: Tab = 'grades') => `#/course/${courseId}/${tab}`;
