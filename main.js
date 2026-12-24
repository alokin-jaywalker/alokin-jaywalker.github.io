import { connect } from './gpu.js';
import { bakeRoad } from './road.js';
import { lampGLSL, loadLamp } from './lamp.js';
import { programme, sag, GROUNDS, SPREAD, BACK, DRIFT, PEAK } from './programme.js';

const canvas = document.querySelector('canvas'), nameTag = document.querySelector('h1'), root = document.documentElement;
const query = new URLSearchParams(location.search), shot = query.has('shot');                 // ?shot: stands still, for taking pictures. ?seed=7: always the same order
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const E_DIM = 1.2, E_BRIGHT = 2.3, TAU = 2 * Math.PI, wave = (t, s) => 0.5 - 0.5 * Math.cos((t / s) * TAU);

// the camera the lamp was traced with
const A = (-22 * Math.PI) / 180, E = (-11 * Math.PI) / 180, away = 0.21 / Math.tan(Math.PI / 18);
const uZ = [Math.sin(A) * Math.cos(E), Math.sin(E), Math.cos(A) * Math.cos(E)], flat = Math.hypot(uZ[0], uZ[2]), uX = [uZ[2] / flat, 0, -uZ[0] / flat];
const uY = [uZ[1] * uX[2] - uZ[2] * uX[1], uZ[2] * uX[0] - uZ[0] * uX[2], uZ[0] * uX[1] - uZ[1] * uX[0]], uEye = [uZ[0] * away, uZ[1] * away, uZ[2] * away + 0.035];

const seed = +(query.get('seed') ?? Math.floor(Math.random() * 1e6)); const at = programme(seed);
let gpu, picture, still = {}, sharpness = 1, clock = 0, jump = 0, leaving, ink;

const ratio = () => (parseFloat(query.get('dpr')) || Math.min(devicePixelRatio, innerWidth < 600 ? 2 : 1.5)) * sharpness;
function resize() { canvas.width = Math.round(innerWidth * ratio()); canvas.height = Math.round(innerHeight * ratio()); }

function view(near) {                                                                       // near: 0 far, 1 close by
  const wide = innerWidth / innerHeight, tall = wide < 0.8, far = tall ? 0.78 : 0.62, k = far * (0.96 / far) ** near;      // on a phone the camera stands closer: the dots must stay visible
  const side = Math.min(innerHeight * 0.98, innerWidth * 1.1) * k * (tall ? 0.94 : 1);
  return { side, near, off: tall ? [0.061, 0.03] : [Math.min(0.1 * (wide - 1), 0.09) / k, 0.012 / k] };      // on a phone: exactly in the middle
}
const smooth = (x) => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
const words = document.createRange(); words.selectNodeContents(nameTag);
function reached(mix, { side, off }) {                                                       // has the next ground arrived under the name? The same sum as in the shader
  const b = words.getBoundingClientRect(), edge = 0.1 + 0.35 * mix;
  const p = 0.42 * Math.hypot((b.left + b.width / 2 - innerWidth / 2) / side - off[0], (innerHeight / 2 - b.top - b.height / 2) / side - off[1]) - 0.05;
  return mix * (0.3 * Math.hypot(innerWidth, innerHeight) / side + edge) - Math.max(p, 0) > -edge / 2;
}

let phase = 0, seen = 0;                                                                    // after a click the programme jumps ahead. The drifting light does not: it catches up, gently
function frame(t) {
  const lag = ((((jump - phase + DRIFT / 2) % DRIFT) + DRIFT) % DRIFT) - DRIFT / 2, dt = Math.min(Math.max(t - seen, 0), 0.1); seen = t; phase += Math.min(Math.max(lag, -1.6 * dt), 1.6 * dt);
  const quiet = calm.matches, k = quiet ? 1 : wave(t + phase + DRIFT / 2 - PEAK, DRIFT), state = at(quiet ? 0 : t + jump), { now, before, mix, look, near } = state, gone = leaving?.scene === now,
    letGo = gone ? 1 - smooth((t + jump - now.end + BACK) / 3) : 1, red = gone ? leaving.red * letGo : state.red, eye = view(gone ? near * leaving.near : near), a = quiet ? 0 : t % 7200;
  const road = now.ground === 'road' ? now : before ?? now, to = (a, b) => a + (b - a) * red, calmer = 1 - 0.5 * (gone ? leaving.all : state.all > 0 ? 1 : 0), steady = gone ? Math.max(leaving.steady * letGo, state.steady) : state.steady, hum = gone ? leaving.hum * letGo : state.hum, strong = quiet ? 0 : look.strong * (1 - steady) + 0.65 * calmer * hum;      // the red is never quite still either
  const nextInk = (before && !reached(mix, eye) ? before : now).ink;
  if (nextInk !== ink) root.style.setProperty('--ink', (ink = nextInk));
  gpu.show(picture, {
    ...still, uRes: [canvas.width, canvas.height], uSide: eye.side * (canvas.width / innerWidth), uOff: eye.off, uTime: t % 1000,
    uK: k, uE: E_DIM * (E_BRIGHT / E_DIM) ** k, uWide: +gpu.wide, uRed: red, uAll: gone ? leaving.all * letGo : state.all, uFan: -0.10 + 0.16 * Math.sin(a * 0.31), uLook: [0.25 * Math.sin(a * 0.23) - 0.35 * eye.near, 0.12 * Math.sin(a * 0.17 + 1) + 0.1], uDip: quiet ? 0 : look.dip * (1 - steady) + 0.1 * calmer * hum, uCrackle: strong, uSag: 1 + (sag(t) - 1) * strong, uSpill: 1 + 1.4 * strong,
    uPool: look.pool, uCaustic: look.caustic, uWake: look.wake, uGlassLight: look.glass, uVignette: look.vignette, uLamp: to(look.lamp * (1 + 0.3 * (gone ? leaving.swell * letGo : state.swell ?? 0)), 1), uEmbers: look.embers, uEdge: look.edge * (1 - red),
    uGround: GROUNDS[(before ?? now).ground], uNext: GROUNDS[now.ground], uMix: before ? mix : 0,
    uRich: road.rich ?? 0, uTurn: [23, 41, 31, 97].map((s, i) => (quiet ? i : ((t / s) % 1) * TAU)), uDrift: [a * 0.0011, a * 0.0007],
  });
}

function next() {                                                                           // click, tap or key: on to the next ground
  if (calm.matches) return;
  const t = clock + jump, { now, near, red, all, swell, steady, hum } = at(t); if (t - now.start < SPREAD) return;
  if (leaving?.scene === now || (near < 0.01 && red < 0.01 && swell < 0.01)) { if (near * (leaving?.scene === now ? leaving.near : 1) < 0.01) jump += now.end - t; }      // far away already: straight on
  else if (now.end - t > BACK) { leaving = { scene: now, near: Math.max(near, 0), red, all, swell, steady, hum }; jump += now.end - t - BACK; }                        // close by: first walk back, from wherever the camera is
}
let sum = 0, frames = 0, slower = 0, settled = false;
function watch(took) {                                                                        // a weak graphics chip gets fewer pixels, not fewer frames. But if fewer pixels do not help (a phone that saves battery stays at 30), they come back
  if (settled || took > 200) return;
  sum += took; if (++frames < 60) return;
  const mean = sum / frames; sum = frames = 0;
  if (slower && mean > slower * 0.9) { sharpness /= 0.8; settled = true; resize(); }
  else if (mean > 24 && sharpness > 0.5) { slower = mean; sharpness *= 0.8; resize(); }
  else slower = 0;
}

async function start() {
  gpu = connect(canvas); if (!gpu) return void root.classList.add('still');                 // no WebGL 2: a still picture instead
  const size = Math.min(innerWidth, innerHeight) < 600 ? 640 : 1280;                          // phones get the small pictures: a third of the data
  still = { ...(await loadLamp(gpu, size)), ...bakeRoad(gpu), uGrey: 0.85, uX, uY, uZ, uEye };
  picture = gpu.program(lampGLSL); resize(); addEventListener('resize', resize);
  window.lab = { frame, ready: true, programme: at, renderer: { domElement: canvas } };
  if (shot) return void root.classList.add('on', 'shot');
  frame(0); gpu.finish();                                                                   // the first picture takes longest: fade in only once it is there
  await new Promise(requestAnimationFrame);
  let last = performance.now();
  const loop = (ms) => {
    const took = Math.max(ms - last, 0); last = ms; clock += Math.min(took, 100) / 1000;      // the clock stops while nobody looks: back from another app, it goes on where it was
    watch(took); frame(clock); requestAnimationFrame(loop);                                 // first the size, then the picture: a new size empties the canvas
  };
  requestAnimationFrame(loop);
  root.classList.add('on'); setTimeout(() => root.style.setProperty('--change', '.35s'), 1500);
  canvas.addEventListener('click', next); addEventListener('keydown', (e) => { if (['ArrowRight', ' ', 'Enter'].includes(e.key) && !e.repeat) next(); });
  canvas.addEventListener('webglcontextlost', () => setTimeout(() => location.reload(), 1000));
}
start().catch((error) => { console.error(error); root.classList.remove('on'); root.classList.add('still'); });
