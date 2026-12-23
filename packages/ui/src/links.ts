import { BRIGHTSPACE_ORIGIN } from '@darkspace/core';

/** Resolves a link found in course data. Returns null unless it ends up http(s). */
export function safeUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw, BRIGHTSPACE_ORIGIN);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}
