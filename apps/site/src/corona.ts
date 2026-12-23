const VERTEX = `attribute vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }`;

/* Units are sun radii: the sun and the moon are both 1 across from the middle. */
const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform vec2 moon;
uniform float time;

float hash(vec3 p) {
  p = fract(p * .3183099 + .1);
  p *= 17.;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}

void main() {
  vec2 p = (gl_FragCoord.xy / size * 2. - 1.) * 2.1;
  float d = length(p);
  vec2 way = p / max(d, .001);
  float apart = length(moon);

  // Streamers: noise that varies around the disc, and only slowly along each ray.
  float broad = noise(vec3(way * 1.5, time * .05));
  float fine = noise(vec3(way * 7., d * .5 - time * .12));
  float hair = noise(vec3(way * 22., d * .8 - time * .08));
  float reach = mix(1.1, 4.6, 1. - broad) + (fine - .5) * 1.8;
  float past = max(d - 1., 0.);
  float corona = exp(-past * reach) * (.55 + .5 * fine + .22 * hair);
  corona *= smoothstep(.985, 1.01, d) * (1. - smoothstep(.0, 1.2, apart) * .8);
  float ring = exp(-past * 34.) * smoothstep(.98, 1.004, d);

  // Whatever part of the sun the moon hasn't covered, and the glare around it.
  float sun = smoothstep(1.004, .992, d) * smoothstep(1.0, 1.014, length(p - moon));
  vec2 bead = apart > .0001 ? -moon / apart : vec2(0.);
  float glare = exp(-length(p - bead) * mix(9., 2.2, smoothstep(0., .9, apart))) * smoothstep(.0, .06, apart);

  vec3 hot = vec3(1., .93, .97), pink = vec3(.94, .31, .62), deep = vec3(.42, .07, .3);
  vec3 color = mix(deep, pink, smoothstep(.05, .6, corona)) * corona;
  color += mix(pink, hot, .55) * ring * .9;
  color += hot * sun + mix(pink, hot, .6) * glare * .95;
  color *= smoothstep(2.1, 1.25, d);
  color += (hash(vec3(gl_FragCoord.xy, 1.)) - .5) / 200. * step(.01, color.r);
  color = clamp(color, 0., 1.);
  gl_FragColor = vec4(color, max(color.r, max(color.g, color.b)));
}`;

/** Draws the hero's eclipse. The moon slides into place once, then leans away from the pointer. */
export function startCorona(canvas: HTMLCanvasElement, still: boolean) {
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: true });
  if (!gl) return;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  // One triangle that covers the canvas.
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, 'at');
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'at'), 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const [size, moon, time] = [at('size'), at('moon'), at('time')];

  const REST = { x: 0.03, y: 0.022 };
  const lean = { x: 0, y: 0 };
  const goal = { x: 0, y: 0 };
  const began = performance.now();

  function draw(now: number) {
    const seconds = (now - began) / 1000;
    const arrive = still ? 0 : (1 - Math.min(1, seconds / 2.8)) ** 3;
    lean.x += (goal.x - lean.x) * 0.05;
    lean.y += (goal.y - lean.y) * 0.05;
    gl!.uniform2f(size, canvas.width, canvas.height);
    gl!.uniform2f(moon, REST.x + arrive * 1.7 + lean.x, REST.y + arrive * 1.05 + lean.y);
    gl!.uniform1f(time, seconds + 20);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  function resize() {
    // It's a soft picture, so full retina resolution would be wasted.
    const side = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 1.5));
    canvas.width = canvas.height = side;
    gl!.viewport(0, 0, side, side);
    if (still) draw(performance.now());
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  if (still) return;

  addEventListener(
    'pointermove',
    ({ clientX, clientY, pointerType }) => {
      if (pointerType === 'touch') return;
      goal.x = (clientX / innerWidth - 0.75) * 0.11;
      goal.y = (0.35 - clientY / innerHeight) * 0.09;
    },
    { passive: true },
  );

  let frame = 0;
  const loop = (now: number) => {
    draw(now);
    frame = requestAnimationFrame(loop);
  };
  new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry?.isIntersecting) frame = requestAnimationFrame(loop);
  }).observe(canvas);
}
