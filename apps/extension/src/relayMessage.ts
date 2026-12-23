import type { HttpResult } from '@darkspace/core';

export interface RelayRequest {
  type: 'brightspace-get';
  path: string;
}

export type RelayResponse = { result: HttpResult } | { failed: true };

export function isRelayRequest(message: unknown): message is RelayRequest {
  const candidate = message as Partial<RelayRequest> | null | undefined;
  return candidate?.type === 'brightspace-get' && typeof candidate.path === 'string';
}
