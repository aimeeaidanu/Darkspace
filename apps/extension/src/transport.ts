import type { Get, HttpResult } from '@darkspace/core';

const isPublic = (path: string) => path === '/d2l/api/versions/';
const looksSignedOut = ({ status }: HttpResult) => (status >= 300 && status < 400) || [401, 403, 404].includes(status);

/**
 * Calls Brightspace straight from the dashboard page, which normally works. If those
 * calls look signed out and have never succeeded, it tries an open Brightspace tab,
 * and keeps using whichever route worked.
 *
 * `relay` resolves to null when no Brightspace tab can answer.
 */
export function createTransport(direct: Get, relay: (path: string) => Promise<HttpResult | null>): Get {
  let route: 'undecided' | 'direct' | 'relay' = 'undecided';

  return async (path) => {
    if (route === 'relay' && !isPublic(path)) {
      const result = await relay(path);
      if (result) return result;
      route = 'undecided'; // That tab was closed.
    }

    const result = await direct(path);
    if (isPublic(path) || route === 'direct') return result;
    if (result.status === 200) {
      route = 'direct';
      return result;
    }
    if (!looksSignedOut(result)) return result;

    const relayed = await relay(path);
    if (relayed?.status !== 200) return result;
    route = 'relay';
    return relayed;
  };
}
