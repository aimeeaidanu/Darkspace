import type { Client, Course, CourseLabel } from '@darkspace/core';
import type { Gradescope } from '@darkspace/gradescope';
import { getContext, setContext } from 'svelte';
import type { Readable } from 'svelte/store';
import type { Clock } from './clock.svelte.ts';

export interface GradescopePlatform {
  /** Asks for access to gradescope.com if needed. Resolves to false if the reader says no. */
  allow(): Promise<boolean>;
  /** Starts a login, like the one below. */
  signIn(): void;
  /** Gives the access and any session back. */
  disconnect(): Promise<void>;
  /** What connecting involves on this platform, as a sentence or two. */
  about: string;
}

/** What differs between the extension and the desktop app. */
export interface Platform {
  /** Starts a login. The dashboard retries by itself when the window regains focus. */
  signIn(): void;
  /** Opens a checked http(s) URL. Without it, links open in a new tab. */
  openExternal?(url: string): void;
  /** A problem outside the dashboard itself, such as a login that didn't take. */
  notice?: Readable<string | null>;
  /** Ends the app's own session. Leave out where the browser owns the session. */
  signOut?(): Promise<void>;
  gradescope: GradescopePlatform;
}

export interface AppContext {
  client: Client;
  gradescope: Gradescope;
  platform: Platform;
  clock: Clock;
  /** What to call a course, including the reader's own name for it. Reactive. */
  labelOf(course: Course): CourseLabel;
}

const KEY = Symbol('app');

export const provideApp = (context: AppContext) => setContext(KEY, context);
export const useApp = () => getContext<AppContext>(KEY);
