import { describe, expect, it } from 'vitest';
import { getJson, isApiPath, limitConcurrency, type HttpResult } from '../src/index.ts';

describe('isApiPath', () => {
  it.each([
    '/d2l/api/versions/',
    '/d2l/api/lp/1.65/enrollments/myenrollments/?orgUnitTypeId=3&bookmark=a%2Bb',
    '/d2l/api/le/1.101/9001/content/toc',
  ])('allows %s', (path) => expect(isApiPath(path)).toBe(true));

  it.each([
    '/d2l/home',
    'https://purdue.brightspace.com/d2l/api/versions/',
    '//evil.example/d2l/api/',
    '/d2l/api/../lms/logout',
    '/d2l/api/%2e%2e/lms/logout',
    '/d2l/api//evil.example/',
    '/d2l/api/@evil.example',
    '/d2l/api\\..\\home',
    '/d2l/api/versions/#x',
    '/d2l/api/versions/\r\nCookie: x',
    '/d2l/api/versions/\n',
    '/d2l/apiary/',
    '',
  ])('rejects %j', (path) => expect(isApiPath(path)).toBe(false));
});

describe('getJson', () => {
  const kindOf = (result: HttpResult) =>
    getJson(async () => result, '/d2l/api/versions/').then(
      () => 'ok',
      (error) => error.kind,
    );

  it.each([
    [{ status: 200, body: '[]' }, 'ok'],
    [{ status: 302, body: '' }, 'signed-out'],
    [{ status: 401, body: '' }, 'signed-out'],
    [{ status: 200, body: '\n<!DOCTYPE html><title>Login</title>' }, 'signed-out'],
    [{ status: 403, body: '' }, 'forbidden'],
    [{ status: 404, body: '' }, 'not-found'],
    [{ status: 429, body: '' }, 'server'],
    [{ status: 503, body: '' }, 'server'],
    [{ status: 200, body: '{ Errors: [' }, 'bad-response'],
  ])('maps %j to %s', async (result, kind) => expect(await kindOf(result)).toBe(kind));

  it('reports a rejected request as offline', async () => {
    const failing = () => Promise.reject(new TypeError('network'));
    await expect(getJson(failing, '/d2l/api/versions/')).rejects.toMatchObject({ kind: 'offline' });
  });

  it('never passes on a path outside the API', async () => {
    let called = false;
    const get = async () => ((called = true), { status: 200, body: '{}' });
    await expect(getJson(get, '/d2l/logout')).rejects.toThrow('Refusing');
    expect(called).toBe(false);
  });
});

describe('limitConcurrency', () => {
  it('never exceeds the limit and still finishes after failures', async () => {
    let running = 0;
    let peak = 0;
    const get = limitConcurrency(async (path) => {
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running--;
      if (path.endsWith('3')) throw new Error('boom');
      return { status: 200, body: path };
    }, 2);

    const results = await Promise.allSettled(Array.from({ length: 9 }, (_, i) => get(`/${i}`)));
    expect(peak).toBe(2);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(8);
  });
});
