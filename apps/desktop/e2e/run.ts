/*
 * Drives the real desktop app, in the system webview, against the mock Brightspace.
 * Scripts injected into each window click through it and report by requesting
 * /d2l/api/mock-report/{step}, which the mock server records.
 */
import { startMock } from '@darkspace/mock';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BINARY = fileURLToPath(new URL('../src-tauri/target/debug/darkspace-mock', import.meta.url));
const REPORT = '/d2l/api/mock-report/';

const helpers = `
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (check) => { for (;;) { const found = check(); if (found) return found; await sleep(50); } };
  const invoke = (command, args) => window.__TAURI_INTERNALS__.invoke(command, args);
  const report = (step) => invoke('api_get', { path: '${REPORT}' + step });
  const text = (value) => until(() => document.body?.innerText.includes(value));
  const gone = (value) => until(() => !document.body.innerText.includes(value));
  const click = async (name) => (await until(() => [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === name && !b.disabled))).click();
  const savedKeys = () => new Promise((resolve, reject) => {
    const open = indexedDB.open('darkspace', 1);
    open.onerror = reject;
    open.onsuccess = () => {
      const keys = open.result.transaction('cache').objectStore('cache').getAllKeys();
      keys.onsuccess = () => { open.result.close(); resolve(keys.result); };
    };
  });
  setTimeout(() => report('stuck-showing-' + document.body.innerText.slice(0, 80).replace(/[^A-Za-z]+/g, '-')), 18000);
  const refused = (promise) => promise.then(() => false, () => true);
`;

const firstRun = `(async () => { ${helpers}
  await text('Log in to see your courses'); await report('signed-out');
  await click('Log in to Brightspace');
  await text('Homework 3: Emergency stop'); await report('logged-in');
  if (await refused(invoke('open_external', { url: 'file:///etc/passwd' }))) await report('file-link-refused');
  if (await refused(invoke('api_get', { path: '/d2l/home' }))) await report('non-api-path-refused');
  if (await refused(fetch('http://localhost:4599/direct'))) await report('page-fetch-refused');
  if (document.cookie === '') await report('no-cookies-in-page');
  location.hash = '#/settings';
  await click('Connect Gradescope');
  await text('Pretend Robotics'); await report('gradescope-connected');
  location.hash = '#/'; await text('Rook endgames'); await report('gradescope-shown');
  if (await refused(invoke('gradescope_get', { path: '/logout' }))) await report('other-gradescope-path-refused');
  if (await refused(invoke('gradescope_get', { path: '/d2l/api/versions/' }))) await report('sites-kept-apart');
  if ((await savedKeys()).some((key) => key.startsWith('gradescope/'))) await report('gradescope-saved');
  location.hash = '#/settings';
  await click('Disconnect Gradescope');
  await text('Read-only.'); await sleep(500);
  const { status } = await invoke('gradescope_get', { path: '/account' });
  const left = (await savedKeys()).filter((key) => key.startsWith('gradescope/'));
  if (status === 401 && left.length === 0) await report('gradescope-disconnected');
  location.hash = '#/'; await text('Homework 3: Emergency stop');
  if (!document.body.innerText.includes('Rook endgames')) await report('brightspace-unaffected');
  await sleep(500);
  await click('Refresh');
  await text('Your session expired.'); await text('Homework 3: Emergency stop'); await report('expired');
  await click('Log in again');
  await gone('Your session expired.'); await report('logged-in-again');
})()`;

const secondRun = `(async () => { ${helpers}
  await text('Homework 3: Emergency stop'); await report('cache-kept');
  await until(() => !document.body.innerText.includes('Refreshing…')); await sleep(500);
  await report(document.body.innerText.includes('Your session expired') ? 'session-not-kept' : 'session-kept');
  location.hash = '#/settings';
  await click('Log out');
  await text("You're logged out"); await report('logged-out');
  await click('Start again');
  await text('Log in to see your courses'); await report('nothing-left');
})()`;

const loginPage = `addEventListener('load', async () => {
  const { __TAURI_INTERNALS__: tauri } = window;
  for (const [command, args] of [['api_get', { path: '/d2l/api/versions/' }], ['log_out', {}], ['gradescope_get', { path: '/account' }]]) {
    const allowed = await Promise.resolve().then(() => tauri.invoke(command, args)).then(() => true, () => false);
    await fetch('${REPORT}login-page-' + (allowed ? 'COULD-CALL-' : 'blocked-from-') + command);
  }
  setTimeout(() => document.querySelector('#sso, #approve, #gradescope-login')?.click(), 200);
})`;

const mock = await startMock({ port: 4599 });
let app: ChildProcess | undefined;

const reported = (step: string) => mock.requests.some(({ path }) => path === REPORT + step);

async function expectStep(step: string) {
  const deadline = Date.now() + 20_000;
  while (!reported(step)) {
    if (Date.now() > deadline) throw new Error(`Never saw: ${step}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  console.log(`  ✓ ${step}`);
}

let output = '';

function launch(script: string) {
  app = spawn(BINARY, {
    env: { ...process.env, MOCK_MAIN_SCRIPT: script, MOCK_LOGIN_SCRIPT: loginPage },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  app.stdout?.on('data', (data) => (output += data));
  app.stderr?.on('data', (data) => (output += data));
}

async function quit() {
  if (!app || app.exitCode !== null) return;
  const exited = new Promise((resolve) => app?.once('exit', resolve));
  app.kill();
  await exited;
}

try {
  console.log('First launch');
  launch(firstRun);
  await expectStep('signed-out');
  await expectStep('logged-in');
  for (const step of ['login-page-blocked-from-api_get', 'login-page-blocked-from-log_out']) await expectStep(step);
  for (const step of ['file-link-refused', 'non-api-path-refused', 'page-fetch-refused', 'no-cookies-in-page']) await expectStep(step);
  for (const step of ['gradescope-connected', 'login-page-blocked-from-gradescope_get', 'gradescope-shown']) await expectStep(step);
  for (const step of ['other-gradescope-path-refused', 'sites-kept-apart', 'gradescope-saved']) await expectStep(step);
  for (const step of ['gradescope-disconnected', 'brightspace-unaffected']) await expectStep(step);
  const pages = mock.requests.filter(({ path }) => path.startsWith('/courses/'));
  if (!pages.length || !pages.every(({ cookies }) => cookies.includes('_gradescope_session') && !cookies.includes('mock_analytics'))) {
    throw new Error('Gradescope pages must be asked for with the session cookie and without analytics cookies');
  }
  mock.expireSession();
  mock.stallHome(); // The login window has to get past this by itself.
  await expectStep('expired');
  await expectStep('logged-in-again');
  const homes = mock.requests.filter(({ path }) => path === '/d2l/home').length;
  if (homes < 4) throw new Error('The stalled page was never asked for again');
  console.log('  ✓ recovered from a stalled login page');
  await new Promise((resolve) => setTimeout(resolve, 1000));
  await quit();

  console.log('Second launch');
  launch(secondRun);
  await expectStep('cache-kept');
  await expectStep('logged-out');
  await expectStep('nothing-left');
  console.log(`  (after a restart the session was ${reported('session-kept') ? 'kept' : 'not kept'})`);

  if (mock.requests.some(({ path }) => path.includes('COULD-CALL'))) throw new Error('The login page reached an app command');
  if (mock.requests.some(({ method }) => method !== 'GET')) throw new Error('A request was not a GET');
  if (/d2lSe(ssion|cureSession)Val|_gradescope_session/.test(output)) throw new Error('A cookie name showed up in the app output');
  console.log('Desktop app passed.');
} catch (error) {
  console.error(String(error), '\nLast requests:', mock.requests.slice(-8), '\nApp output:', output);
  process.exitCode = 1;
} finally {
  await quit();
  await mock.close();
}
