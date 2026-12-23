import type { Module } from './types.ts';

export function countTopics(module: Module): { total: number; unread: number } {
  let total = module.topics.length;
  let unread = module.topics.filter((topic) => topic.unread).length;
  for (const child of module.modules) {
    const counts = countTopics(child);
    total += counts.total;
    unread += counts.unread;
  }
  return { total, unread };
}
