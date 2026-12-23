export interface HttpResult {
  status: number;
  body: string;
}

/**
 * Supplied by each app. Performs one authenticated GET against Brightspace.
 *
 * It must resolve for every HTTP status (redirects are reported as 3xx, not
 * followed) and reject only when no response arrived.
 */
export type Get = (path: string) => Promise<HttpResult>;

export type FailureKind =
  | 'signed-out'
  | 'forbidden'
  | 'not-found'
  | 'offline'
  | 'server'
  | 'bad-response';

export class ApiError extends Error {
  readonly kind: FailureKind;
  readonly status: number | null;

  constructor(kind: FailureKind, status: number | null = null) {
    super(status === null ? kind : `${kind} (HTTP ${status})`);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
  }
}

export function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError('bad-response');
}

const API_PATH = /^\/d2l\/api\/[A-Za-z0-9_\-./]*(\?[A-Za-z0-9_\-.~%=&]*)?$/;

/** True only for a plain path under /d2l/api/ that cannot climb out of it. */
export function isApiPath(path: string): boolean {
  const pathname = path.split('?', 1)[0] ?? '';
  return API_PATH.test(path) && !pathname.includes('..') && !pathname.includes('//');
}

export async function getJson(get: Get, path: string): Promise<unknown> {
  if (!isApiPath(path)) throw new Error(`Refusing to request ${path}`);

  let result: HttpResult;
  try {
    result = await get(path);
  } catch {
    throw new ApiError('offline');
  }

  const { status, body } = result;
  // Brightspace sends signed-out visitors to a login page instead of answering 401.
  if (status === 401 || (status >= 300 && status < 400)) throw new ApiError('signed-out', status);
  if (status === 403) throw new ApiError('forbidden', status);
  if (status === 404) throw new ApiError('not-found', status);
  if (status < 200 || status >= 300) throw new ApiError('server', status);
  if (body.trimStart().startsWith('<')) throw new ApiError('signed-out', status);

  try {
    return JSON.parse(body);
  } catch {
    throw new ApiError('bad-response', status);
  }
}

/** Caps how many requests run at once, so a home view with many courses stays polite. */
export function limitConcurrency(get: Get, limit: number): Get {
  let running = 0;
  const waiting: (() => void)[] = [];

  return async (path) => {
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    else running++;
    try {
      return await get(path);
    } finally {
      // Hand the slot straight to the next request, so `running` stays accurate.
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}
