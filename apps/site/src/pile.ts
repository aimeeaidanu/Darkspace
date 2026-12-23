import Matter from 'matter-js';

const { Bodies, Body, Composite, Constraint, Engine, Sleeping } = Matter;
const STEP = 1000 / 60;

/** Drops the tiles onto the closing headline. They land on the words, and they can be thrown. */
export function startPile(section: HTMLElement) {
  const pile = section.querySelector<HTMLElement>('.pile')!;
  const tiles = [...pile.children] as HTMLElement[];
  const radii = tiles.map((tile) => parseFloat(getComputedStyle(tile).borderRadius) || 28);
  pile.classList.add('live');

  const engine = Engine.create({ enableSleeping: true });
  let solids: Matter.Body[] = [];

  /** The floor, the walls and, where there's room to fall past them, the headline and button. */
  function build() {
    Composite.remove(engine.world, solids);
    const { width, height, left, top } = section.getBoundingClientRect();
    const fixed = { isStatic: true, friction: 0.6 };
    solids = [
      Bodies.rectangle(width / 2, height + 100, width * 3, 200, fixed),
      Bodies.rectangle(-100, height / 2 - 1000, 200, height + 4000, fixed),
      Bodies.rectangle(width + 100, height / 2 - 1000, 200, height + 4000, fixed),
      ...[...section.querySelectorAll(width > 900 ? 'h2 span, .actions' : '.none')].map((element) => {
        const box = element.getBoundingClientRect();
        // Line boxes are taller than the letters in them.
        const trim = element.tagName === 'SPAN' ? box.height * 0.12 : 0;
        return Bodies.rectangle(box.left - left + box.width / 2, box.top - top + box.height / 2, box.width, box.height - trim * 2, {
          ...fixed,
          chamfer: { radius: 8 },
        });
      }),
    ];
    Composite.add(engine.world, solids);
  }
  build();

  const sizes = tiles.map((tile) => ({ width: tile.offsetWidth, height: tile.offsetHeight }));
  const bodies = tiles.map((_, index) => {
    const { width, height } = sizes[index]!;
    // Most fall to the right of the headline, where there's room to pile up.
    const across = index % 4 === 0 ? 0.25 + Math.random() * 0.3 : 0.6 + Math.random() * 0.34;
    return Bodies.rectangle(section.clientWidth * across, -120 - index * 150, width, height, {
      angle: (Math.random() - 0.5) * 1.6,
      restitution: 0.32,
      friction: 0.5,
      frictionAir: 0.012,
      chamfer: { radius: Math.min(radii[index]!, height / 2 - 1) },
    });
  });
  Composite.add(engine.world, bodies);

  function place() {
    for (const [index, body] of bodies.entries()) {
      const { width, height } = sizes[index]!;
      tiles[index]!.style.transform =
        `translate(${body.position.x - width / 2}px, ${body.position.y - height / 2}px) rotate(${body.angle}rad)`;
    }
  }
  place();

  let grip: Matter.Constraint | null = null;
  const local = (event: PointerEvent) => {
    const { left, top } = section.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  };
  for (const [index, tile] of tiles.entries()) {
    const body = bodies[index]!;
    const release = () => {
      if (!grip || grip.bodyB !== body) return;
      Composite.remove(engine.world, grip);
      grip = null;
      tile.classList.remove('held');
      // A hard flick shouldn't be able to push a tile through a wall.
      const { x, y } = body.velocity;
      const speed = Math.hypot(x, y);
      if (speed > 45) Body.setVelocity(body, { x: (x / speed) * 45, y: (y / speed) * 45 });
    };
    tile.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || grip) return;
      const point = local(event);
      tile.setPointerCapture(event.pointerId);
      tile.classList.add('held');
      for (const other of bodies) Sleeping.set(other, false);
      grip = Constraint.create({
        pointA: point,
        bodyB: body,
        pointB: { x: point.x - body.position.x, y: point.y - body.position.y },
        length: 0,
        stiffness: 0.12,
        damping: 0.1,
      });
      Composite.add(engine.world, grip);
    });
    tile.addEventListener('pointermove', (event) => {
      if (grip?.bodyB === body) grip.pointA = local(event);
    });
    tile.addEventListener('pointerup', release);
    tile.addEventListener('pointercancel', release);
  }

  let width = section.clientWidth;
  new ResizeObserver(() => {
    build();
    // Bring back anything a narrower window left outside.
    if (section.clientWidth !== width) {
      width = section.clientWidth;
      for (const body of bodies) {
        Sleeping.set(body, false);
        if (body.position.x > width - 40) Body.setPosition(body, { x: width - 80, y: body.position.y });
      }
    }
  }).observe(section);

  let frame = 0;
  let before = 0;
  let owed = 0;
  function loop(now: number) {
    owed = Math.min(owed + now - before, STEP * 4);
    before = now;
    for (; owed >= STEP; owed -= STEP) Engine.update(engine, STEP);
    place();
    frame = requestAnimationFrame(loop);
  }
  // Starts once the headline is really on screen, so nobody misses the drop.
  new IntersectionObserver(
    ([entry]) => {
      cancelAnimationFrame(frame);
      if (!entry?.isIntersecting) return;
      before = performance.now();
      frame = requestAnimationFrame(loop);
    },
    { rootMargin: '0px 0px -30% 0px' },
  ).observe(section);
}
