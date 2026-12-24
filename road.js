// The asphalt. Its stones are drawn once into textures when the page opens; after that the shader only mixes them.
// Two kinds share the same stones: relief, and lens (uRich = 1), where slow sheets of bent air gather and thin the light.
export const roadGLSL = /* glsl */ `
  uniform sampler2D uMacro, uSwirl, uFine, uFineB, uHorizon, uLens; uniform float uRich, uGrey; uniform vec4 uTurn; uniform vec2 uDrift;
  struct Road { vec2 slope; float h; vec3 albedo; float tone; float gloss; float pool; vec3 inner; float occ; vec4 hor; float glint; vec2 lift; };
  const mat2 RA = mat2(.9563, .2924, -.2924, .9563), RC = mat2(.8387, .5446, -.5446, .8387);      // every layer is turned by its own angle, so no repeat lines up with another
  const mat2 RD = mat2(.6018, .7986, -.7986, .6018);
  // 1 in the light, 0 in the shadow of a neighbour. to: where the light comes from, in the plane of the road (unit); rise: how high it stands (tangent)
  float roadShade(Road r, vec2 to, float rise) {
    vec2 l = RA * to; vec4 w = max(vec4(l, -l), 0.); w *= w;
    float hz = 2. * dot(w, r.hor);
    return smoothstep(hz * .7 - .04, hz * 1.2 + .08, rise);
  }
  // v: the way to the eye in the road's own frame (xy as p, z out of the road). 
  Road road(vec2 p, vec3 v) {
    Road r;
    vec2 u0 = RA * p / 0.320 + .37, ua = u0, gx = 1.4 * dFdx(u0), gy = 1.4 * dFdy(u0);       // read a little softer than the screen asks for: grit smaller than a pixel must not shimmer
    float lod = .5 * log2(max(dot(gx, gx), dot(gy, gy)) * 4194304.0);
    // relief: walk down the line of sight until it meets a stone, so a stone hides what lies behind it
    vec2 k = RA * (v.xy / max(v.z, .5)) * 0.01031;
    if (dot(k, k) > 1e-12) {
      float zA = .9, hA = 0., zB = .9, hB = 0.;
      for (int i = 0; i < 5; i++) { hB = textureGrad(uFine, ua + k * (zB - .3), gx, gy).b; if (hB >= zB) break; zA = zB; hA = hB; zB -= .17; }
      float fa = zA - hA, fb = hB - zB;
      ua += k * (mix(zA, zB, clamp(fa / max(fa + fb, 1e-4), 0., 1.)) - .3);
    }
    vec4 a = textureGrad(uFine, ua, gx, gy), b = textureGrad(uFineB, ua, gx, gy), hz = textureGrad(uHorizon, ua, gx, gy);
    r.lift = (ua - u0) * RA * 0.320;
    vec4 e = textureGrad(uFine, RC * (p + r.lift) / 0.0608 + .7, gx * 5.26, gy * 5.26), m = texture(uMacro, RC * p / 2.6 + .5);
    float h = a.b, top = b.a, id = b.r, id2 = b.b;
    float wear = smoothstep(.42, .6, m.r), warm = smoothstep(.3, .7, m.b);
    float tarLevel = .11 * smoothstep(.5, .74, m.g), tar = smoothstep(.05, -.05, h - tarLevel);     // where the binder has come up, only the taller stones stand out
    vec2 slope = (((a.rg - .5) * 5.) * RA + .2 * ((e.rg - .5) * 5.) * RC) * (1. - .9 * tar);
    float occ = mix(b.g, 1., .7 * tar);
    float tone = a.a * mix(.72, 1.28, e.a) * (1. - .9 * tar) * mix(.4, 1.25, wear);
    vec3 mineral = mix(vec3(.8, .92, 1.08), vec3(1.1, .96, .8), warm);
    r.albedo = (vec3(.006) + .19 * tone * mineral) * mix(.3, 1., occ);
    r.gloss = clamp(mix(.85, .35, top * wear), 0., 1.);
    r.glint = (.35 + .65 * (1. - top * wear)) * smoothstep(2.6, .4, lod);                   // highlights smaller than a pixel are left out
    r.slope = slope; r.h = h; r.tone = tone; r.pool = 0.; r.occ = occ; r.hor = hz * (1. - .8 * tar);

    // a slow lens: two sheets of bent air slide over each other. D is how far the colours are carried, tr how much they are gathered (negative) or thinned
    vec2 pc = p;
    vec4 l1 = texture(uLens, RC * pc / 1.8 + uDrift * 1.6), l2 = texture(uLens, RD * pc / .6 - uDrift.yx * 3.4 + .3);
    float sw = .75 + .25 * sin(uTurn.w), much = mix(1., 2.2, uRich);
    vec2 D = (.035 * (l1.rg * RC) + .012 * sw * (l2.rg * RD)) * much;
    float tr = (.035 / 1.8 * l1.b + .012 / .6 * sw * l2.b) * much;
    D -= uRich * .010 * pc / (dot(pc, pc) + .03);                                    // and the lamp bends them around itself
    if (uRich > .5) tr = -3.2 * ((l1.a - .925) + sw * (l2.a - .925));              // lens: where the sheets are thick they gather. (The curvature of the noise itself has the grid of the noise in it: clouds cut by it end on straight lines)
    float lim = .8, gain = exp(-lim * tanh(tr / lim));                            // relief: gathered up to 2.2 times, thinned to under a half
    if (uRich > .5) gain = exp(-.42 * tr / sqrt(1. + .16 * tr * tr));              // lens: no plateau and so no edge anywhere: it only ever leans
    vec2 lean = slope * .012;                                      // a wet flank shows what lies a little way off in the direction it leans
    #define SEEN(s) texture(uSwirl, RC * (pc + (s) * (D + lean)) / 2.1 + .2 + uDrift * .7)
    vec4 g1 = SEEN(1.), g2 = SEEN(mix(1.5, 1.25, uRich)), g3 = SEEN(mix(2.1, 1.55, uRich));                             // red, plum and violet are carried by different amounts: they slide against each other
    #define CLOUDS(Q) clamp((.6 * Q.r + .4 * Q.g - .5) * mix(2.6, 1.8, uRich) + .5, 0., 1.)
    vec3 G = vec3(CLOUDS(g1), CLOUDS(g2), CLOUDS(g3));                              // lens: the clouds end softly
    float u = fract(id * 13.7 + 7. * m.a), u2 = fract(id * 71.3 + 3. * m.r), u3 = fract(id * 37.1 + 5. * m.b), u4 = fract(id2 * 53.7 + 9. * m.g);   // per stone: which wake first, how bright, how willing, how wet; different in every repeat of the tile
    float gs = gain - 1., film0 = (1. - top) * (1. - .7 * occ);
    vec3 lean3 = mix(vec3(.80, .96, 1.20), vec3(1.22, .94, .88), smoothstep(-.4, .6, gs));          // thinned: a breath cooler; gathered: a breath warmer
    r.albedo *= mix(vec3(.70 + .30 * gain), max(1. + gs * (.10 + .55 * u3 * u3 * top), .5) * mix(vec3(1.), lean3, .5 * min(1.5 * abs(gs), 1.)), uRich);   // relief: the grey light gathers and thins as a whole. lens: stone by stone, each as much as it likes, and it leans the colour of the stone itself
    r.glint *= (.6 + .4 * gain) * (1. + uRich * 2.5 * step(.9, u4) * smoothstep(.3, .55, h));         // lens: one stone in ten is wetter than the rest: a calm point of light on its top
    #define RIM(X) (X > .42 ? exp(-(X - .42) / .045) : exp(-(.42 - X) / .02))
    vec3 rim = uRich * vec3(RIM(G.x), RIM(G.y), RIM(G.z)) * smoothstep(-.2, .25, gs) * smoothstep(.36, .58, g2.a);    // lens: where it gathers, a colour piles up against the edge of its cloud as light does in a fold of glass: sharp outside, soft inside. Red, plum and violet are bent by different amounts, so their edges lie next to each other
    float red = step(id2, mix(.78, .62, uRich)), vio = uRich * step(.84, id2);                         // most stones answer to the red, some to the plum, in lens a few to the violet
    float rimc = red > .5 ? rim.x : vio > .5 ? rim.z : rim.y, F = ((red > .5 ? G.x : vio > .5 ? G.z : G.y) + .3 * rimc) * mix(1., gain, .7);
    float on = smoothstep(0., .1, mix(.55, 1.35, uRich) * F * sqrt(F) + .012 - u);
    float own = .5 + .5 * sin(uTurn.x + 6.2832 * id + 7. * g1.b);
    float mag = mix(.35 + .65 * pow(u2, 4.), (.17 + .25 * u2 + pow(u2, 9.)) * (1. + 2.4 * rimc) * (.6 + .4 * red), uRich) * (.6 + .4 * own);  // lens: many dull, few bright
    vec3 hue = red > .5 ? mix(vec3(.55, .02, .02), vec3(1., .2, .025), u2 * u2 * u2) : vec3(.30, .025, .13);
    if (uRich > .5) hue = red > .5 ? mix(mix(vec3(.40, .012, .035), vec3(.62, .035, .012), u3), vec3(1., .24, .03), pow(u2, 6.)) : vio > .5 ? vec3(.12, .04, .34) : mix(vec3(.30, .025, .13), vec3(.34, .02, .20), u3);
    float body = (.45 + 1.2 * tone) * top * smoothstep(.15, .30, h) * mix(.8, 1.7, smoothstep(.25, .5, h)) * (1. - .9 * tar) * mix(.6, 1., occ);     // only stones of a millimetre and more hold light, the taller the more: grit that glows would glitter
    vec3 lit = hue * on * mag * body;
    r.inner = lit * vec3(1.25, mix(.35, 1.25, smoothstep(.02, .30, lit.r)), 1.);
    vec3 lamp0 = r.inner;                                                           // the light in the stones themselves
    vec3 fr = vec3(G.x, G.y * (1. - .6 * G.x), G.z * (1. - .8 * G.x)); fr *= fr;    // where the three do not lie on each other, a fringe of plum and of cold violet shows
    r.inner += (vec3(.40, .02, .015) * fr.x + vec3(.20, .02, .10) * fr.y + vec3(.045, .055, .28) * fr.z) * gain * (.003 + mix(.035, .04, uRich) * film0);
    if (uRich > .5) {
      r.inner += (vec3(.50, .03, .02) * rim.x + vec3(.30, .02, .15) * rim.y + vec3(.09, .05, .34) * rim.z) * .11 * film0;              // and the same edges in the wet between the stones
      float cool = smoothstep(.05, .45, -gs) * (1. - G.x);                                                         // where the lens thins, a deep blue-green stays in a few stones
      r.inner += vec3(.010, .055, .10) * cool * (.09 * step(.75, u3) * body + .04 * film0);
    }
    // back to black and grey: the haze between the stones thins, and whatever is plum or violet turns into pale grey light on the stone. Red and orange embers stay
    r.inner = mix(r.inner, lamp0 + (r.inner - lamp0) * .30, uGrey);
    float cold = max(r.inner.b - .6 * r.inner.g, 0.) * uGrey;
    r.inner = max(r.inner - cold * vec3(1.7, 0., .9), 0.) + cold * vec3(.42, .41, .40);
    r.albedo *= 1. + .55 * uGrey;

    return r;
  }
`;

// metres wide: wear, risen binder, warm and cool stone (uPass 0) and marbled fields for whatever drifts (uPass 1)
const macroGLSL = /* glsl */ `
  in vec2 vUv; uniform float uPass;
  float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 grad(vec2 i, vec2 n, float seed) { float a = 6.2832 * hash1(mod(i, n) + seed); return vec2(cos(a), sin(a)); }
  float gnoise(vec2 uv, vec2 n, float seed) { vec2 g = uv * n, i = floor(g), f = g - i, u = f * f * f * (f * (f * 6. - 15.) + 10.);   // repeats with the tile, no grid to be seen
    return .5 + .7 * mix(mix(dot(grad(i, n, seed), f), dot(grad(i + vec2(1., 0.), n, seed), f - vec2(1., 0.)), u.x),
      mix(dot(grad(i + vec2(0., 1.), n, seed), f - vec2(0., 1.)), dot(grad(i + 1., n, seed), f - 1.), u.x), u.y); }
  float fbm(vec2 uv, vec2 n, float seed) { return .55 * gnoise(uv, n, seed) + .3 * gnoise(uv + .13, n * 2., seed + 1.) + .15 * gnoise(uv + .29, n * 4., seed + 2.); }
  void main() {
    vec2 w = vec2(fbm(vUv, vec2(3.), 1.), fbm(vUv, vec2(3.), 5.)) - .5;
    if (uPass < .5) color = vec4(fbm(vUv + .12 * w, vec2(2., 7.), 11.),      // wear, in long streaks as wheels leave them
      fbm(vUv + .2 * w, vec2(4.), 21.), fbm(vUv + .15 * w, vec2(3.), 31.), fbm(vUv - .2 * w, vec2(6.), 41.));
    else {                                                                            // bent twice, as paint is marbled
      vec2 w2 = vec2(fbm(vUv + .5 * w, vec2(3.), 13.), fbm(vUv + .5 * w, vec2(3.), 17.)) - .5;
      color = vec4(fbm(vUv + .7 * w2, vec2(3.), 23.), fbm(vUv - .6 * w2 + .3 * w, vec2(5.), 29.), w2 + .5);
    }
  }
`;

// which way the lens bends (xy), and how thick it is (a)
const lensGLSL = /* glsl */ `
  in vec2 vUv; uniform float uPass;
  float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 grad(vec2 i, vec2 n, float seed) { float a = 6.2832 * hash1(mod(i, n) + seed); return vec2(cos(a), sin(a)); }
  float gnoise(vec2 uv, vec2 n, float seed) { vec2 g = uv * n, i = floor(g), f = g - i, u = f * f * f * (f * (f * 6. - 15.) + 10.);   // repeats with the tile, no grid to be seen
    return .5 + .7 * mix(mix(dot(grad(i, n, seed), f), dot(grad(i + vec2(1., 0.), n, seed), f - vec2(1., 0.)), u.x),
      mix(dot(grad(i + vec2(0., 1.), n, seed), f - vec2(0., 1.)), dot(grad(i + 1., n, seed), f - 1.), u.x), u.y); }
  float fbm(vec2 uv, vec2 n, float seed) { return .55 * gnoise(uv, n, seed) + .3 * gnoise(uv + .13, n * 2., seed + 1.) + .15 * gnoise(uv + .29, n * 4., seed + 2.); }

  float pot(vec2 uv) { return gnoise(uv, vec2(3.), 71.) + .55 * gnoise(uv + .31, vec2(5.), 83.) + .3 * gnoise(uv + .57, vec2(8.), 91.); }      // smooth: what it gathers must not be finer than what it bends
  void main() {
    float e = 2. / 512., c = pot(vUv), xp = pot(vUv + vec2(e, 0.)), xm = pot(vUv - vec2(e, 0.)), yp = pot(vUv + vec2(0., e)), ym = pot(vUv - vec2(0., e));
    color = vec4(vec2(xp - xm, yp - ym) / (2. * e) / 3., (xp + xm + yp + ym - 4. * c) / (e * e) / 3., c);      // the bend is about 1 long, its gathering about 30
  }
`;

// the stones: first a sheet of heights (uPass 0), from it the slopes (1), the open sky above every point (2) and the horizons in four directions (3)
const stonesGLSL = /* glsl */ `
  in vec2 vUv; uniform float uPass;
  const float MM = 320.0, HMM = 2.2;        // the tile in mm; height 1 stands this many mm proud
  float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec4 hash4(vec2 p) { vec4 q = fract(p.xyxy * vec4(.1031, .1030, .0973, .1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
  float pnoise(vec2 uv, vec2 n, float seed) { vec2 g = uv * n, i = floor(g), f = g - i; f = f * f * (3. - 2. * f);   // repeats with the tile
    #define PN(o) hash1(mod(i + o, n) + seed)
    return mix(mix(PN(vec2(0.)), PN(vec2(1., 0.)), f.x), mix(PN(vec2(0., 1.)), PN(vec2(1.)), f.x), f.y); }
  float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
  struct Hit { float h; float bare; vec4 rnd; float foot; };

  // One size of crushed stone. A stone is a convex polygon of five faces, each flank with its own steepness,
  // and a tilted top that is broken once. Worn edges are rounded a little.
  void stones(vec2 uv, float n, float keep, float amp, float seed, inout Hit hit) {
    vec2 g = uv * n, i = floor(g), f = g - i; float mm = MM / n;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y), w = mod(i + o, n) + seed;
      vec4 r = hash4(w), r2 = hash4(w + 31.7);
      if (r.w > keep) continue;
      vec2 q = f - o - .5 - (r.xy - .5) * .6;
      float rad = mix(.27, .5, r.z);
      if (dot(q, q) > rad * rad * 1.9) continue;
      float an = r2.x * 6.2832, ca = cos(an), sn = sin(an);
      q = mat2(ca, sn, -sn, ca) * q; q.x *= mix(.75, 1.3, r2.y);
      float flank = 1e3;
      for (int k = 0; k < 5; k++) {
        vec4 e = hash4(w + float(k) * 7.31 + 3.);
        float b = (float(k) + e.x * .8) * 1.2566;
        flank = min(flank, (rad * mix(.62, 1., e.y) - dot(vec2(cos(b), sin(b)), q)) * mm * mix(1.1, 3., e.z));
      }
      if (flank <= 0.) continue;
      vec4 e = hash4(w + 77.); vec2 qm = q * mm;
      float H = amp * mm * mix(.6, 1., r2.z);               // a stone stands out by a part of its own size: the rest is in the road
      float cap = smin(H + dot(qm, (e.xy - .5) * .5), H * mix(.85, 1.3, e.z) + dot(qm, (r2.wz - .5) * .9), min(.1, .05 * mm));
      float hh = smin(cap, flank, min(.22, .11 * mm)) / HMM;
      if (hh > hit.h) { hit.h = hh; hit.bare = smoothstep(-.05, .3, flank - cap); hit.rnd = hash4(w + 113.); }
    }
  }

  uniform sampler2D uSheet;
  Hit surface(vec2 uv) {
    vec2 wv = uv + .0016 * vec2(pnoise(uv, vec2(24.), 1.), pnoise(uv, vec2(24.), 2.)) + .0005 * vec2(pnoise(uv, vec2(90.), 3.), pnoise(uv, vec2(90.), 4.));
    Hit hit = Hit(0., 0., vec4(0.), 0.);
    stones(wv, 56., .13, .30, 11., hit);               // 3 to 5 mm, a few
    stones(wv + .31, 112., .62, .36, 23., hit);        // 1.5 to 3 mm
    stones(wv + .57, 200., .85, .42, 37., hit);        // 1 to 1.5 mm
    stones(wv + .83, 352., .90, .46, 51., hit);        // 0.5 to 1 mm
    stones(wv + .19, 600., .85, .58, 67., hit);        // grit
    float mastic = .045 + .05 * pnoise(uv, vec2(70.), 5.) + .03 * pnoise(uv, vec2(330.), 7.);
    hit.foot = hit.h - mastic;
    if (mastic > hit.h) { hit.h = mastic; hit.bare = 0.; hit.rnd = vec4(.5, .5, -1., 0.); }
    else hit.h += .02 * hit.bare * pnoise(uv, vec2(520.), 9.);
    return hit;
  }
  #define H(x, y) texture(uSheet, vUv + vec2(x, y) / 2048.).r
  void main() {
    if (uPass < .5) {
      Hit c = surface(vUv);
      float kind = c.rnd.z, open = c.bare * smoothstep(.04, .4, c.rnd.x), tone;                 // some stones never lost their coat
      float speck = pnoise(vUv, vec2(1024.), 17.) - .5;
      if (kind < 0.) tone = .025 + .16 * smoothstep(.84, .97, pnoise(vUv, vec2(1024.), 13.));    // binder with a few pale grains of sand
      else {
        float base = kind < .45 ? .17 : kind < .8 ? .32 : kind < .96 ? .52 : .82;              // mostly dark stone, a little grey, few pale ones
        base *= (1. + speck * (kind > .8 && kind < .96 ? .7 : .25)) * mix(.75, 1.15, c.rnd.y);
        tone = base * mix(.1, 1., open);
      }
      color = vec4(c.h, tone, kind < 0. ? .5 : c.rnd.y, kind < 0. ? 0. : open);
    } else if (uPass < 1.5) {
      vec4 c = texture(uSheet, vUv);
      vec2 slope = vec2(H(1., 0.) - H(-1., 0.), H(0., 1.) - H(0., -1.)) * 7.040;       // mm per mm
      color = vec4(clamp(slope * .2 + .5, 0., 1.), clamp(c.r, 0., 1.), clamp(c.g, 0., 1.));
    } else if (uPass < 2.5) {
      vec4 c = texture(uSheet, vUv); float sky = 0.;
      for (int i = 0; i < 16; i++) {                                              // two rings, half a millimetre and a good millimetre away
        float an = float(i) * .7854 + (i < 8 ? 0. : .39), d = i < 8 ? 3. : 7.;
        sky += clamp((H(cos(an) * d, sin(an) * d) - c.r) * 14.080 / d, 0., 1.6) * (i < 8 ? 1. : .8);
      }
      color = vec4(c.b, clamp(1. - sky / 16. * 1.7, 0., 1.), fract(c.b * 37.31 + .17), c.a);
    } else {
      float h = texture(uSheet, vUv).r; vec4 hz = vec4(0.);
      for (int i = 0; i < 10; i++) {
        float d = i < 4 ? float(i) + 1. : i < 6 ? float(i) * 2. - 3. : i == 6 ? 10. : i == 7 ? 14. : i == 8 ? 19. : 26.;      // 1 2 3 4 5 7 10 14 19 26 texels
        hz = max(hz, (vec4(H(d, 0.), H(0., d), H(-d, 0.), H(0., -d)) - h) / d);
      }
      color = clamp(hz * 7.040, 0., 1.);      // half the tangent
    }
  }
`;

const SIZE = 2048;
export function bakeRoad(gpu) {
  const stones = gpu.program(stonesGLSL), fields = gpu.program(macroGLSL), soft = { float: true, repeat: true }, sharp = { repeat: true, mips: true, anisotropy: 4 };
  const sheet = gpu.draw(stones, SIZE, { uPass: 0 }, { ...soft, nearest: true }), from = (uPass) => gpu.draw(stones, SIZE, { uPass, uSheet: sheet }, sharp);
  const road = { uFine: from(1), uFineB: from(2), uHorizon: from(3), uMacro: gpu.draw(fields, 512, { uPass: 0 }, soft), uSwirl: gpu.draw(fields, 512, { uPass: 1 }, soft), uLens: gpu.draw(gpu.program(lensGLSL), 512, {}, soft) };
  gpu.forget(sheet);
  return road;
}
