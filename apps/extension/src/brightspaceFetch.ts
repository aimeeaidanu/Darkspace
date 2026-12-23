import { BRIGHTSPACE_ORIGIN, isApiPath, type HttpResult } from '@darkspace/core';

/**
 * The extension's only call to Brightspace: a GET under /d2l/api/. The browser attaches its
 * own Brightspace cookies; this code never sees them.
 */
export async function brightspaceFetch(path: string): Promise<HttpResult> {
  if (!isApiPath(path)) throw new Error('Not a Brightspace API path');
  const response = await fetch(BRIGHTSPACE_ORIGIN + path, {
    method: 'GET',
    credentials: 'include',
    redirect: 'manual',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  // A blocked redirect has status 0. Core reads any 3xx as "log in again".
  if (response.type === 'opaqueredirect') return { status: 302, body: '' };
  return { status: response.status, body: await response.text() };
}
