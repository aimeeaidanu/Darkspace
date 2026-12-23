import { ApiError, type Get } from '@darkspace/core';

export const GRADESCOPE_ORIGIN = 'https://www.gradescope.com';

export const ACCOUNT = '/account';
export const coursePath = (courseId: string) => `/courses/${courseId}`;

/** The only two pages this app reads. */
export function isGradescopePath(path: string): boolean {
  return path === ACCOUNT || /^\/courses\/\d+$/.test(path);
}

export async function getPage(get: Get, path: string): Promise<Document> {
  if (!isGradescopePath(path)) throw new Error(`Refusing to request ${path}`);

  let result;
  try {
    result = await get(path);
  } catch {
    throw new ApiError('offline');
  }

  const { status, body } = result;
  // Signed-out visitors get a 401 or a redirect to the login page.
  if (status === 401 || (status >= 300 && status < 400)) throw new ApiError('signed-out', status);
  if (status === 403) throw new ApiError('forbidden', status);
  if (status === 404) throw new ApiError('not-found', status);
  if (status < 200 || status >= 300) throw new ApiError('server', status);

  // A parsed document is inert: its scripts don't run and its images don't load.
  const page = new DOMParser().parseFromString(body, 'text/html');
  if (page.querySelector('form[action="/login"]')) throw new ApiError('signed-out', status);
  return page;
}
