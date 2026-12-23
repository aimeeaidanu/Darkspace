import type { HttpResult } from '@darkspace/core';
import { GRADESCOPE_ORIGIN, isGradescopePath } from '@darkspace/gradescope';

/** Optional in the manifest, so the browser only grants it when the reader connects. */
export const GRADESCOPE_ACCESS = { origins: [`${GRADESCOPE_ORIGIN}/*`] };

/**
 * The extension's only call to Gradescope: a GET of /account or /courses/{id}. The browser
 * attaches its own Gradescope cookies; this code never sees them.
 */
export async function gradescopeFetch(path: string): Promise<HttpResult> {
  if (!isGradescopePath(path)) throw new Error('Not a Gradescope page this app reads');
  // Access can be taken back in the browser's settings. Signing in again asks for it again.
  if (!(await chrome.permissions.contains(GRADESCOPE_ACCESS))) return { status: 401, body: '' };
  const response = await fetch(GRADESCOPE_ORIGIN + path, {
    method: 'GET',
    credentials: 'include',
    redirect: 'manual',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  if (response.type === 'opaqueredirect') return { status: 302, body: '' };
  return { status: response.status, body: await response.text() };
}
