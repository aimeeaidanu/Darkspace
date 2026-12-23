const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** Where `value` is between two points, from 0 to 1. */
const between = (value: number, from: number, to: number) => clamp((value - from) / (to - from));
const easeOut = (value: number) => 1 - (1 - value) ** 3;
const easeInOut = (value: number) => (value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2);

interface Scene {
  element: HTMLElement;
  /** Reads the page and says how far along the scene is. */
  measure(): number;
  draw(progress: number): void;
  shown: number;
}

/** Drives everything tied to the scroll position, easing towards it so a notched mouse wheel looks smooth too. */
export function startScroll() {
  const scenes: Scene[] = [];
  const add = (element: HTMLElement, measure: () => number, draw: (progress: number) => void) =>
    scenes.push({ element, measure, draw, shown: NaN });

  /** 0 when a tall section reaches the top of the screen, 1 when its pinned part lets go. */
  const pinned = (element: HTMLElement) => () => {
    const { top, height } = element.getBoundingClientRect();
    return clamp(-top / (height - innerHeight));
  };
  /** 0 when a section appears at the bottom, 1 when it leaves at the top. */
  const passing = (element: HTMLElement) => () => {
    const { top, height } = element.getBoundingClientRect();
    return clamp((innerHeight - top) / (height + innerHeight));
  };

  for (const element of document.querySelectorAll<HTMLElement>('[data-track]')) {
    add(element, passing(element), (t) => element.style.setProperty('--t', t.toFixed(4)));
  }

  const eclipse = document.querySelector<HTMLElement>('.eclipse')!;
  add(eclipse, pinned(eclipse), (p) => {
    const width = eclipse.clientWidth;
    const height = innerHeight;
    // Large enough to cover the corners, with a little to spare.
    const full = Math.hypot(width, height) * 0.56;
    const moon = easeInOut(between(p, 0.46, 0.86));
    const set = (name: string, value: string) => eclipse.style.setProperty(name, value);
    set('--sun', `${8 + full * between(p, 0, 0.32) ** 2.4}px`);
    set('--lit', String(between(p, 0.1, 0.2)));
    set('--moon', `${full}px`);
    set('--mx', `${width / 2 + (1 - moon) * (width / 2 + full * 1.3)}px`);
    set('--my', `${height / 2 - (1 - moon) * full * 0.7}px`);
    set('--told', String(between(p, 0.84, 0.92)));
  });

  const due = document.querySelector<HTMLElement>('.due')!;
  const cards = [...due.querySelectorAll('li')];
  add(due, pinned(due), (p) => {
    for (const [index, card] of cards.entries()) {
      const { x, y, r } = card.dataset;
      const left = 1 - easeOut(between(p, 0.12 + index * 0.09, 0.42 + index * 0.09));
      // Loose cards drift a little until it's their turn.
      const drift = p * 30 * (index % 2 ? -1 : 1);
      card.style.transform = `translate(${left * Number(x)}vw, calc(${left * Number(y)}vh + ${left * drift}px)) rotate(${left * (Number(r) + drift / 5)}deg)`;
    }
    due.style.setProperty('--sorted', between(p, 0.72, 0.84).toFixed(3));
  });

  const glass = document.querySelector<HTMLElement>('.window')!;
  add(
    glass,
    () => {
      // The section's position, because the window's own is changed by its tilt.
      const top = glass.offsetTop + glass.parentElement!.getBoundingClientRect().top;
      return between(top, innerHeight * 0.42, innerHeight);
    },
    (tip) => glass.style.setProperty('--tip', tip.toFixed(4)),
  );

  const claim = document.querySelector<HTMLElement>('.privacy h2')!;
  const words = claim.textContent.trim().split(/\s+/).map((text) => {
    const word = document.createElement('span');
    word.className = 'word-lit';
    word.textContent = text;
    return word;
  });
  claim.replaceChildren(...words.flatMap((word) => [word, ' ']));
  add(
    claim,
    () => {
      const { top, height } = claim.getBoundingClientRect();
      return clamp((innerHeight * 0.82 - top) / (height + innerHeight * 0.22));
    },
    (lit) => {
      for (const [index, word] of words.entries()) word.classList.toggle('on', lit * words.length > index);
    },
  );

  let frame = 0;
  let before = 0;
  function tick(now: number) {
    const follow = 1 - Math.exp(-(now - before) / 70);
    before = now;
    let moving = false;
    const goals = scenes.map((scene) => scene.measure());
    for (const [index, scene] of scenes.entries()) {
      const goal = goals[index]!;
      if (scene.shown === goal) continue;
      const next = scene.shown + (goal - scene.shown) * follow;
      // The first draw lands at once, so a reload halfway down starts in the right state.
      scene.shown = Number.isNaN(next) || Math.abs(goal - next) < 0.0004 ? goal : next;
      moving ||= scene.shown !== goal;
      scene.draw(scene.shown);
    }
    frame = moving ? requestAnimationFrame(tick) : 0;
  }
  function wake() {
    if (frame) return;
    before = performance.now() - 16;
    frame = requestAnimationFrame(tick);
  }
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => {
    for (const scene of scenes) scene.shown = NaN;
    wake();
  });
  wake();
}
