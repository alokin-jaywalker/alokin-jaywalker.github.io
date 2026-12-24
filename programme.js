// What is shown when: one ground after another, in random order. Every scene starts far away; most of them come closer, slowly: the first one always, and never two in a row that do not.
export const GROUNDS = { road: 0, black: 1, orange: 2, white: 3 };
const SCENES = [{ ground: 'road', rich: 1 }, { ground: 'black' }, { ground: 'road', rich: 0 }, { ground: 'orange' }, { ground: 'white' }];
const INK = { road: ['#ff7c14', '#f4efe6'], black: ['#ff7c14', '#f4efe6'], orange: ['#140903', '#f4efe6'], white: ['#140903', '#c95000'] };      // the colours the name can be read in
const FLICKERS = { soft: { dip: 0.1, strong: 0 }, strong: { dip: 0.1, strong: 1 }, off: { dip: 0, strong: 0 } };
const FIRST = { dip: 0.1, strong: 0.85 };                                                      // the first scene always flickers a bit, from the first second: nobody should take the page for a picture. It also walks closer and turns red sooner, and is over sooner
const MOODS = {                                                                            // how much light the lamp gives
  balanced: { pool: 26.6, caustic: 0.118, wake: 0.7, glass: 0.7, vignette: 0.6, lamp: 1, embers: 1 },
  intimate: { pool: 10.5, caustic: 0.0833, wake: 0.35, glass: 0.36, vignette: 0.96, lamp: 0.9, embers: 0.4 },
  rich: { pool: 161, caustic: 0.583, wake: 1.4, glass: 0.9, vignette: 0.42, lamp: 1.06, embers: 1.2 },
};
export const RISE = 4.2, HOLD = 5.5, FALL = 4.5;                       // seconds: a red moment comes up, stands still, lets go
export const DRIFT = 16, PEAK = 12, SWELL = 3;                                                          // seconds: the light drifts from red to orange and back, and swells before a red moment
// Where signal red stands out, measured (0 = drowns, 0.5 = cuts through): road and black in the dim moods 0.40-0.49, white 0.32, anything 'rich' 0.27-0.37, deep orange 0.05
const STANDS_OUT = { road: ['intimate', 'balanced'], black: ['intimate', 'balanced'], white: ['intimate', 'balanced'] };
export const SPREAD = 4.2, BACK = 5;                                                        // seconds: the next ground spreads, the camera walks back before it does
const clamp = (x) => Math.min(Math.max(x, 0), 1), ease = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };

// red moments. 'lamp': the whole lamp burns in signal red and the figure is gone, 'figure': only the figure does and nothing else changes, 'both': they take turns, the figure first, 'off'
export function programme(seed, red = 'both') {
  let state = (seed * 2654435761) >>> 0, bag = [], since = 1; const list = [], kinds = red === 'both' ? ['figure', 'lamp'] : [red]; let reds = 0;
  const rand = () => { state = (state + 0x6d2b79f5) >>> 0; let x = Math.imul(state ^ (state >>> 15), 1 | state); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32; };
  const pick = (from) => from[Math.floor(rand() * from.length)], other = (from, last) => pick(Object.keys(from).filter((k) => k !== last));
  function more() {                                                                        // a shuffled bag: each ground comes once before any comes again, and never two roads in a row
    const last = list[list.length - 1]; if (!bag.length) bag = [...SCENES];
    let from = bag.filter((s) => s.ground !== last?.ground); if (!from.length) from = SCENES.filter((s) => s.ground !== last.ground);
    since++; const clear = from.filter((s) => STANDS_OUT[s.ground]), scene = pick(red !== 'off' && since >= 2 && clear.length ? clear : from); bag = bag.filter((s) => s !== scene);
    const kind = red !== 'off' && STANDS_OUT[scene.ground] && (since >= 2 || (last && rand() < 0.25)) ? kinds[reds++ % kinds.length] : undefined; if (kind) since = 0;      // the first scene, then about every second one
    const start = last ? last.end : 0, zoom = !last?.zoom || rand() < 0.6, drawn = other(FLICKERS, last?.flicker), flicker = last ? drawn : 'strong', mood = kind ? pick(STANDS_OUT[scene.ground].filter((m) => m !== last?.mood)) : other(MOODS, last?.mood);      // flicker and mood: always another one than before
    let wait = 4 + 3 * rand(), way = 9 + 4 * rand(), rest = 2.5 + 3 * rand(), stop, hold = last ? HOLD : 4;
    if (kind) {                                                                            // the red cuts in when the drifting light is at its most orange. While it holds, the glow around the lamp sinks by itself
      const first = start + (zoom ? 11 : 6); stop = Math.ceil((first - PEAK) / DRIFT) * DRIFT + PEAK;
      if (zoom) { way = last ? Math.min(13, stop - start - 2.5) : 9.5; wait = stop - start - 0.5 - way; }
    }
    list.push({ ...scene, stop, hold, kind, flicker, mood, zoom, wait, way, start, end: kind ? stop + RISE + hold + FALL + (!last ? BACK / 2 : zoom ? 1 + BACK : 2) : start + (zoom ? wait + way + rest + BACK : 11 + 5 * rand()), ink: pick(INK[scene.ground]), look: { ...(last ? FLICKERS[flicker] : FIRST), ...MOODS[mood], edge: pick([0.05, 0]) } });
  }
  return (t) => {
    while (!list.length || list[list.length - 1].end <= t) more();
    let i = list.length - 1; while (list[i].start > t) i--;
    const now = list[i], at = t - now.start, before = at < SPREAD ? list[i - 1] : undefined, mix = ease(at / SPREAD), look = { ...now.look };
    if (before) for (const k in look) look[k] = before.look[k] + (look[k] - before.look[k]) * mix;
    const s = now.stop === undefined ? 0 : t - now.stop, off = RISE + now.hold, STOP = off + FALL, held = s > 0 ? smooth(s, 0, RISE) * (1 - smooth(s, off, STOP)) : 0;
    const steady = now.stop === undefined ? 0 : smooth(s, -SWELL - 3, -SWELL) * (1 - smooth(s, STOP, STOP + 2)), hum = s > 0 ? smooth(s, RISE - 0.4, RISE + 1) * (1 - smooth(s, off - 1.2, off)) : 0;      // the current is steady while the colour changes, and hums a little once the red stands
    return { red: held, steady, hum, swell: now.stop === undefined ? 0 : smooth(s, -SWELL, -0.3) * (1 - smooth(s, 0, RISE)), all: now.kind === 'lamp' ? held : 0, now, before, mix, look, near: now.zoom ? ease((at - now.wait) / now.way) * (1 - ease((t - now.end + BACK) / BACK)) : 0 };
  };
}

const smooth = (x, a, b) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
// Unsteady current, for the strong flicker: the whole lamp sags and recovers, once or twice a second, and sometimes rests for a while. 1 = full light.
export function sag(t) {
  const s = (f, p) => 0.5 + 0.5 * Math.sin(t * f * 2 * Math.PI + p), busy = smooth(s(0.11, 1) * 0.6 + s(0.043, 0) * 0.4, 0.3, 0.75);
  return 1 - busy * (0.34 * (s(1.7, 0) * s(0.63, 2)) ** 1.5 + 0.22 * s(0.9, 4) ** 3);
}
