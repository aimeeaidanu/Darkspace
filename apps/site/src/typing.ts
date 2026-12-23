const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Rubs out each course name when it comes into view, and types a better one. */
export function startTyping() {
  const watcher = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        watcher.unobserve(target);
        void rename(target as HTMLElement);
      }
    },
    { rootMargin: '0px 0px -28% 0px' },
  );
  for (const element of document.querySelectorAll('.type')) watcher.observe(element);
}

async function rename(element: HTMLElement) {
  const from = element.textContent;
  const to = element.dataset.to!;
  element.classList.add('typing');
  await pause(500);
  for (let length = from.length; length >= 0; length--) {
    element.textContent = from.slice(0, length);
    await pause(16);
  }
  await pause(220);
  element.classList.add('named');
  for (let length = 1; length <= to.length; length++) {
    element.textContent = to.slice(0, length);
    await pause(55 + Math.random() * 70);
  }
  await pause(900);
  element.classList.remove('typing');
}
