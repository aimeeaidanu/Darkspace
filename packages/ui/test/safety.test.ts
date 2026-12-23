import { createFixtures } from '@darkspace/core/fixtures';
import { describe, expect, it } from 'vitest';
import { safeUrl } from '../src/links.ts';
import { sanitize } from '../src/sanitize.ts';

function clean(html: string): HTMLElement {
  const host = document.createElement('div');
  host.append(sanitize(html));
  return host;
}

describe('safeUrl', () => {
  it.each([
    ['https://example.com/a', 'https://example.com/a'],
    ['http://example.com/', 'http://example.com/'],
    ['/d2l/home/1', 'https://purdue.brightspace.com/d2l/home/1'],
  ])('allows %s', (raw, url) => expect(safeUrl(raw)).toBe(url));

  it.each([
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,<script>1</script>',
    'file:///etc/passwd',
    'vbscript:x',
    'mailto:a@example.com',
    'blob:https://example.com/1',
    'chrome://settings',
    'http://',
    '',
    null,
  ])('rejects %j', (raw) => expect(safeUrl(raw)).toBeNull());
});

describe('sanitize', () => {
  it('keeps formatting and rewrites links', () => {
    const host = clean('<h2>Hi</h2><ul><li><b>one</b></li></ul><a href="/d2l/home" target="_top">home</a>');
    expect(host.querySelector('li b')?.textContent).toBe('one');
    const link = host.querySelector('a')!;
    expect(link.href).toBe('https://purdue.brightspace.com/d2l/home');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
  });

  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg onload=alert(1)><script>alert(1)</script></svg>',
    '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)></style></mglyph></table></mtext></math>',
    '<iframe src="https://evil.example"></iframe>',
    '<object data="https://evil.example"></object><embed src="https://evil.example">',
    '<form action="https://evil.example"><input name=password><button>Log in</button></form>',
    '<style>body{background:url(https://evil.example)}</style>',
    '<p style="background:url(https://evil.example)" onclick="alert(1)" class="card" id="x">text</p>',
    '<link rel=stylesheet href="https://evil.example"><meta http-equiv=refresh content="0;url=https://evil.example"><base href="https://evil.example">',
    '<video src="https://evil.example" autoplay></video><picture><source srcset="https://evil.example"></picture>',
    '<table background="https://evil.example"><tr><td background="https://evil.example">x</td></tr></table>',
    '<a href="javascript:alert(1)">x</a><a href="data:text/html,x">y</a>',
  ])('leaves nothing active in %s', (html) => {
    const host = clean(html);
    expect(host.querySelector('script,style,img,svg,math,iframe,object,embed,form,input,button,link,meta,base,video,source')).toBeNull();
    for (const element of host.querySelectorAll('*')) {
      for (const { name, value } of element.attributes) {
        expect(['href', 'target', 'rel', 'colspan', 'rowspan', 'start', 'alt']).toContain(name);
        if (name === 'href') expect(value).toMatch(/^https?:/);
      }
    }
    expect(host.innerHTML).not.toContain('evil.example');
  });

  it('describes images instead of loading them', () => {
    expect(clean('<img src="https://t.example/a.png" alt="Track map"><img src="b.png">').textContent).toBe('[Image: Track map][Image]');
  });

  it('defuses the hostile fixture announcement', () => {
    const [, hostile] = createFixtures(0).course['9001/news/'] as { Body: { Html: string } }[];
    const host = clean(hostile!.Body.Html);
    expect(host.innerHTML).not.toMatch(/tracker|__pwned|style=|<form/);
    expect(host.textContent).toContain('Team Sprocket');
  });
});

it('never uses {@html} in a component', () => {
  const sources = import.meta.glob<string>('../src/*.svelte', { query: '?raw', import: 'default', eager: true });
  expect(Object.keys(sources).length).toBeGreaterThan(5);
  for (const [file, source] of Object.entries(sources)) {
    expect(source.replace(/\/\/.*$/gm, ''), file).not.toContain('{@html');
  }
});
