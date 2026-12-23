import { expect, it, vi } from 'vitest';
import { createTransport } from '../src/transport.ts';

const ok = { status: 200, body: '{}' };
const no = { status: 403, body: '' };
const API = '/d2l/api/lp/1.65/enrollments/myenrollments/';

it('never touches a tab when direct calls work, even for a later 403', async () => {
  const direct = vi.fn().mockResolvedValueOnce(ok).mockResolvedValue(no);
  const relay = vi.fn();
  const get = createTransport(direct, relay);
  expect(await get(API)).toBe(ok);
  expect(await get(API)).toBe(no);
  expect(relay).not.toHaveBeenCalled();
});

it('switches to the relay when only that works, and stays there', async () => {
  const direct = vi.fn().mockResolvedValue(no);
  const get = createTransport(direct, async () => ok);
  expect(await get(API)).toBe(ok);
  expect(await get(API)).toBe(ok);
  expect(direct).toHaveBeenCalledTimes(1);
});

it('starts over when the relay tab is closed', async () => {
  const relay = vi.fn().mockResolvedValueOnce(ok).mockResolvedValue(null);
  const get = createTransport(async () => no, relay);
  expect(await get(API)).toBe(ok);
  expect(await get(API)).toBe(no);
});

it('does not take the public versions call as proof that cookies work', async () => {
  const direct = vi.fn(async (path: string) => (path.includes('versions') ? ok : no));
  const get = createTransport(direct, async () => ok);
  await get('/d2l/api/versions/');
  expect(await get(API)).toBe(ok);
});

it('does not use the relay for server errors', async () => {
  const relay = vi.fn();
  const failure = { status: 500, body: '' };
  expect(await createTransport(async () => failure, relay)(API)).toBe(failure);
  expect(relay).not.toHaveBeenCalled();
});
