import { startCorona } from './corona.ts';
import { startScroll } from './scroll.ts';
import { startTyping } from './typing.ts';

const calm = !document.documentElement.classList.contains('motion');

const canvas = document.querySelector<HTMLCanvasElement>('.corona')!;
startCorona(canvas, calm);

if (calm) {
  for (const name of document.querySelectorAll<HTMLElement>('.type')) {
    name.textContent = name.dataset.to!;
    name.classList.add('named');
  }
}

const nav = document.querySelector('.nav')!;
let last = scrollY;
function moveNav() {
  nav.classList.toggle('scrolled', scrollY > 20);
  if (Math.abs(scrollY - last) < 6) return;
  nav.classList.toggle('away', scrollY > last && scrollY > 200);
  last = scrollY;
}
addEventListener('scroll', moveNav, { passive: true });
moveNav();

if (!calm) {
  startScroll();
  startTyping();
  // The physics engine is only worth downloading for someone who gets near the bottom.
  const end = document.querySelector('.end')!;
  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      near.disconnect();
      void import('./pile.ts').then(({ startPile }) => startPile(end as HTMLElement));
    },
    { rootMargin: '60% 0px' },
  );
  near.observe(end);
}

/** The demo is on this origin, so the light switch can reach straight into it. */
const lights = document.querySelector<HTMLButtonElement>('#lights')!;
const frame = document.querySelector('iframe')!;
lights.hidden = false;
let bright = false;
function applyLights() {
  const root = frame.contentDocument?.documentElement;
  if (root) root.style.colorScheme = bright ? 'light' : 'dark';
}
lights.addEventListener('click', () => {
  bright = !bright;
  lights.textContent = bright ? 'Lights off' : 'Lights on';
  applyLights();
});
frame.addEventListener('load', applyLights);

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy], [data-copy-from]')) {
  const label = button.textContent;
  const { copy, copyFrom } = button.dataset;
  const text = copy ?? document.getElementById(copyFrom!)!.textContent;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = copy ? 'Copied. Paste it in the address bar' : 'Copied. Now paste it';
    } catch {
      if (copyFrom) document.getElementById(copyFrom)!.classList.add('open');
      button.textContent = copy ? `Couldn’t copy. Type ${copy}` : 'Couldn’t copy. Select the text';
    }
    setTimeout(() => (button.textContent = label), 2200);
  });
}
