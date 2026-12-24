// What is shown when: one ground after another, in random order. Every scene starts far away; most of them come closer, slowly: the first one always, and never two in a row that do not.
export const GROUNDS = { road: 0, black: 1, orange: 2, white: 3 };
const SCENES = [{ ground: 'road', rich: 1 }, { ground: 'black' }, { ground: 'road', rich: 0 }, { ground: 'orange' }, { ground: 'white' }];
const INK = { road: ['#ff6b24', '#f4efe6'], black: ['#ff6b24', '#f4efe6'], orange: ['#140903', '#f4efe6'], white: ['#140903', '#e2440a'] };      // the colours the name can be read in
const FLICKERS = { soft: { dip: 0.1, strong: 0 }, strong: { dip: 0.1, strong: 1 }, off: { dip: 0, strong: 0 } };
const MOODS = {                                                                            // how much light the lamp gives
  balanced: { pool: 26.6, caustic: 0.118, wake: 0.7, glass: 0.7, vignette: 0.6, lamp: 1, embers: 1 },
  intimate: { pool: 10.5, caustic: 0.0833, wake: 0.35, glass: 0.36, vignette: 0.96, lamp: 0.9, embers: 0.4 },
  rich: { pool: 161, caustic: 0.583, wake: 1.4, glass: 0.9, vignette: 0.42, lamp: 1.06, embers: 1.2 },
};
export const SPREAD = 4.2, BACK = 5;                                                        // seconds: the next ground spreads, the camera walks back before it does
const clamp = (x) => Math.min(Math.max(x, 0), 1), ease = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };

export function programme(seed) {
  let state = (seed * 2654435761) >>> 0, bag = []; const list = [];
  const rand = () => { state = (state + 0x6d2b79f5) >>> 0; let x = Math.imul(state ^ (state >>> 15), 1 | state); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32; };
  const pick = (from) => from[Math.floor(rand() * from.length)], other = (from, last) => pick(Object.keys(from).filter((k) => k !== last));
  function more() {                                                                        // a shuffled bag: each ground comes once before any comes again, and never two roads in a row
    const last = list[list.length - 1]; if (!bag.length) bag = [...SCENES];
    let from = bag.filter((s) => s.ground !== last?.ground); if (!from.length) from = SCENES.filter((s) => s.ground !== last.ground);
    const scene = pick(from); bag = bag.filter((s) => s !== scene);
    const chance = rand(), zoom = !last?.zoom || chance < 0.6, wait = 4 + 3 * rand(), way = 9 + 4 * rand(), rest = 4 + 4 * rand(), flicker = other(FLICKERS, last?.flicker), mood = other(MOODS, last?.mood);      // flicker and mood: always another one than before
    const start = last ? last.end : 0;
    list.push({ ...scene, flicker, mood, zoom, wait, way, start, end: start + (zoom ? wait + way + rest + BACK : 13 + 7 * rand()), ink: pick(INK[scene.ground]), look: { ...FLICKERS[flicker], ...MOODS[mood], edge: pick([0.05, 0]) } });
  }
  return (t) => {
    while (!list.length || list[list.length - 1].end <= t) more();
    let i = list.length - 1; while (list[i].start > t) i--;
    const now = list[i], at = t - now.start, before = at < SPREAD ? list[i - 1] : undefined, mix = ease(at / SPREAD), look = { ...now.look };
    if (before) for (const k in look) look[k] = before.look[k] + (look[k] - before.look[k]) * mix;
    return { now, before, mix, look, near: now.zoom ? ease((at - now.wait) / now.way) * (1 - ease((t - now.end + BACK) / BACK)) : 0 };
  };
}

const smooth = (x, a, b) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
// Unsteady current, for the strong flicker: the whole lamp sags and recovers, once or twice a second, and sometimes rests for a while. 1 = full light.
export function sag(t) {
  const s = (f, p) => 0.5 + 0.5 * Math.sin(t * f * 2 * Math.PI + p), busy = smooth(s(0.11, 1) * 0.6 + s(0.043, 0) * 0.4, 0.3, 0.75);
  return 1 - busy * (0.34 * (s(1.7, 0) * s(0.63, 2)) ** 1.5 + 0.22 * s(0.9, 4) ** 3);
}
