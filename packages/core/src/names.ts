import { createPerCourse, type PerCourse } from './perCourse.ts';
import type { Storage } from './storage.ts';

export interface Names extends Pick<PerCourse<string>, 'subscribe' | 'forget'> {
  /** An empty name goes back to Brightspace's. Rejects if it couldn't be saved. */
  rename(courseId: number, name: string): Promise<void>;
}

const MAX_LENGTH = 60;

export function createNames(storage: Storage): Names {
  const { subscribe, set, forget } = createPerCourse(storage, 'course-names', (name) => typeof name === 'string');
  return { subscribe, forget, rename: (courseId, name) => set(courseId, name.trim().slice(0, MAX_LENGTH) || undefined) };
}
