/*
 * A stand-in for purdue.brightspace.com that serves invented fixtures. It copies how
 * the real host treats signed-out visitors: 403 with a non-JSON body for LP calls, an
 * empty 404 for LE calls, and a script redirect to /d2l/login for pages.
 *
 * It also stands in for www.gradescope.com. Their paths don't overlap.
 */
import { createFixtures } from '@darkspace/core/fixtures';
import { createGradescopePages, loginPage } from '@darkspace/gradescope/fixtures';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createHttp, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createHttps } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface MockOptions {
  /** Serves HTTPS with a throwaway certificate for purdue.brightspace.com. */
  https?: boolean;
  port?: number;
  sameSite?: 'Strict' | 'Lax' | 'None';
  /** Refuses API calls that don't come from a Brightspace page. */
  sameOriginOnly?: boolean;
}

export interface MockServer {
  port: number;
  requests: { method: string; path: string; cookies: string[] }[];
  options: MockOptions;
  /** Ends the session on the server; the browser keeps its stale cookies. */
  expireSession(): void;
  expireGradescope(): void;
  /** Leaves the next request for the Brightspace home page without an answer. */
  stallHome(): void;
  close(): Promise<void>;
}

const page = (title: string, body: string) =>
  `<!DOCTYPE html><meta charset="utf-8"><title>${title}</title><body style="font:16px system-ui;padding:2rem">${body}`;

/**
 * Like Microsoft's real page, this one is drawn by script and overrides built-in methods
 * on plain objects. It stays blank if the app tampers with the page's JavaScript, which
 * Tauri's `freezePrototype` setting did to the real login.
 */
const SCRIPTED_SSO = `<script>
  'use strict';
  const view = {};
  view.toString = () => '<h1>Pretend SSO</h1><a id="approve" href="/mock-sso/done">Approve pretend 2FA</a>';
  document.body.innerHTML = view;
</script>`;

export async function startMock(options: MockOptions = {}): Promise<MockServer> {
  const fixtures = createFixtures(Date.now());
  const requests: MockServer['requests'] = [];
  let token: string | null = null;
  const gradescope = createGradescopePages(Date.now());
  let gradescopeToken: string | null = null;
  let stalled = false;

  function signedIn(request: IncomingMessage): boolean {
    const cookies = (request.headers.cookie ?? '').split('; ');
    return token !== null && cookies.includes(`d2lSessionVal=${token}`) && cookies.includes(`d2lSecureSessionVal=${token}`);
  }

  function handle(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? '/', 'http://mock');
    const path = url.pathname;
    // Names only.
    const cookieNames = (request.headers.cookie ?? '').split('; ').map((cookie) => cookie.split('=', 1)[0]!);
    requests.push({ method: request.method ?? '', path: request.url ?? '', cookies: cookieNames });

    const send = (status: number, type: string, body: string, headers: Record<string, string | string[]> = {}) => {
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...headers });
      response.end(body);
    };
    const html = (title: string, body: string) => send(200, 'text/html; charset=utf-8', page(title, body));
    const json = (value: unknown) =>
      send(200, 'application/json; charset=UTF-8', JSON.stringify(value), {
        'access-control-allow-origin': '*',
        'access-control-allow-credentials': 'false',
      });

    if (request.method !== 'GET') return send(405, 'text/plain', '');

    if (path.startsWith('/d2l/api/')) {
      if (path === '/d2l/api/versions/') return json(fixtures.versions);
      const allowed = signedIn(request) && (!options.sameOriginOnly || request.headers['sec-fetch-site'] === 'same-origin');

      if (/^\/d2l\/api\/lp\/1\.65\/enrollments\/myenrollments\/$/.test(path)) {
        if (!allowed) return send(403, 'text/html; charset=utf-8', '{ Errors: [ {Message: "Forbidden"} ] }');
        // Three per page, so every run exercises pagination.
        const start = Number(url.searchParams.get('bookmark') ?? 0);
        const end = start + 3;
        return json({
          PagingInfo: { Bookmark: String(end), HasMoreItems: end < fixtures.enrollments.length },
          Items: fixtures.enrollments.slice(start, end),
        });
      }
      const key = /^\/d2l\/api\/le\/1\.101\/(.+)$/.exec(path)?.[1];
      if (allowed && key && key in fixtures.course) return json(fixtures.course[key]);
      return send(404, 'text/plain', '');
    }

    if (path === '/d2l/home') {
      if (stalled) {
        stalled = false;
        return;
      }
      return signedIn(request)
        ? html('Homepage', '<h1>Mock Brightspace home</h1>')
        : html('', "<script>window.location.replace('/d2l/login?target=%2fd2l%2fhome')</script>");
    }
    if (path === '/d2l/login') return html('Login', '<h1>Mock login</h1><a id="sso" href="/mock-sso">Continue to pretend SSO</a>');
    if (path === '/mock-sso') return html('Pretend SSO', SCRIPTED_SSO);
    if (path === '/mock-sso/done') {
      token = randomUUID();
      const attributes = `; Path=/; HttpOnly; SameSite=${options.sameSite ?? 'Lax'}${options.https ? '; Secure' : ''}`;
      return send(302, 'text/plain', '', {
        location: '/d2l/home',
        'set-cookie': ['d2lSessionVal', 'd2lSecureSessionVal'].map((name) => `${name}=${token}${attributes}`),
      });
    }
    if (path in gradescope) {
      const cookies = (request.headers.cookie ?? '').split('; ');
      return gradescopeToken !== null && cookies.includes(`_gradescope_session=${gradescopeToken}`)
        ? send(200, 'text/html; charset=utf-8', gradescope[path]!)
        : send(401, 'application/json; charset=utf-8', '{"notice":"You must be logged in to access this page."}');
    }
    // The real form POSTs a password. A link is enough here, and keeps this server GET-only.
    if (path === '/login') return send(200, 'text/html; charset=utf-8', `${loginPage}<a id="gradescope-login" href="/mock-gradescope-login">Log in</a>`);
    if (path === '/mock-gradescope-login') {
      gradescopeToken = randomUUID();
      const secure = options.https ? '; Secure; SameSite=None' : '';
      return send(302, 'text/plain', '', {
        location: '/account',
        'set-cookie': [`_gradescope_session=${gradescopeToken}; Path=/; HttpOnly${secure}`, `mock_analytics=1; Path=/${secure}`],
      });
    }
    if (path === '/mock/expire') {
      token = null;
      return html('Expired', 'The mock session has ended.');
    }
    return send(404, 'text/html', page('Not found', `Mock page for ${path.replace(/[^\w/.-]/g, '')}`));
  }

  const server = options.https ? createHttps(throwawayCertificate(), handle) : createHttp(handle);
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, '127.0.0.1', resolve));

  return {
    port: (server.address() as AddressInfo).port,
    requests,
    options,
    expireSession: () => (token = null),
    stallHome: () => (stalled = true),
    expireGradescope: () => (gradescopeToken = null),
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

function throwawayCertificate() {
  const directory = mkdtempSync(join(tmpdir(), 'mock-brightspace-'));
  try {
    const [key, cert] = [join(directory, 'key'), join(directory, 'cert')];
    execFileSync(
      'openssl',
      ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=purdue.brightspace.com', '-keyout', key, '-out', cert],
      { stdio: 'ignore' },
    );
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(directory, { recursive: true });
  }
}
