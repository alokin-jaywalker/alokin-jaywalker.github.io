import { roadGLSL } from './road.js';
// The glass lamp. It was ray-traced once, seen from where the camera stands; the pictures in img/ say, for every pixel:
//   studio   the studio light in the glass
//   face     which point of the lamp's bowl is seen there (rg, times cover), how much of it (b), and the light that leaves the sheets at their edges (a)
//   bend     how far the glass carries the line of sight to the ground (rg), and how much ground is seen (b)
//   tint     what is left of the ground's colour behind the glass
//   light    the light that reaches the ground, seen from above: studio (rgb), lamp (a)
// Drawn live: every dot, the figure, the flicker, the colours, the ground.

// positions are stored with 12 bits: 8 in face and bend, the other 4 in fine
const unpackGLSL = /* glsl */ `
  uniform sampler2D uHigh, uFineBits; uniform float uBend;
  void main() {
    ivec2 i = ivec2(gl_FragCoord.xy); vec3 h = floor(texelFetch(uHigh, i, 0).rgb * 255. + .5), f = floor(texelFetch(uFineBits, i, 0).rgb * 255. + .5);
    float l = uBend > .5 ? f.g : f.r; vec2 low = vec2(floor(l / 16.), mod(l, 16.)), v = (h.rg * 16. + low) / 4095. * 1.1 - .55;
    v *= step(1.5 / 4095., abs(v));                                                        // nothing is exactly nothing
    color = vec4(v * h.b / 255., h.b / 255., uBend > .5 ? 1. : 4. * f.b * f.b / 65025.);
  }`;

export const lampGLSL = /* glsl */ `
  ${roadGLSL}
  uniform sampler2D uStudio, uFace, uBend, uTint, uLight, uFigure; uniform vec2 uRes, uOff; uniform vec3 uEye, uX, uY, uZ;
  uniform float uSide, uE, uDip, uCrackle, uSag, uSpill, uTime, uK;                       // uE: how bright the lamp burns, uK: 0 red .. 1 orange
  uniform float uPool, uCaustic, uWake, uGlassLight, uVignette, uLamp, uEmbers, uEdge;     // the mood
  uniform float uGround, uNext, uMix;                                                      // the ground, the one that comes after it, and how far that has spread
  uniform float uRed, uAll, uFan, uWide; const float uDome = 1.; uniform vec2 uLook;                               // uRed: the light is signal red. uAll: not only the figure, the whole lamp burns. uDome: how hollow the lamp looks. uFan, uLook: where its light opens
  const vec3 K = vec3(3., .20, .007), DEEP = vec3(3., .07, .0095), FULL = vec3(3.4, .0030, .0004), SHARP = vec3(3.4, .0030, .0008); // FULL: the whole lamp, its brightest lenses turn golden. SHARP: only the figure, nothing but red.                      // signal red: stays red five times longer before it turns golden
  vec4 sheet(sampler2D s, vec2 uv) { return textureLod(s, uv, log2(float(textureSize(s, 0).x) / uSide)); }      // a picture of the lamp. The sharpness is worked out here: at the edge of the lamp's square a graphics chip cannot guess it, and draws a line
  float foot(vec2 p) { return length(p) - .15; }                                           // distance from the lamp's foot, metres
  const mat3 TO_P3 = mat3(.8225, .0332, .0171, .1774, .9669, .0724, 0., 0., .9108);      // the usual colours, in the wider space
  vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
  vec3 enc(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
  vec3 film(float e) { return 1. - exp(-e * K); }                                          // one LED colour as a camera sees it: dim is pure red, bright is orange
  vec3 between(vec3 a, vec3 b, float x) { return pow(mix(pow(a, vec3(.42)), pow(b, vec3(.42)), x), vec3(1. / .42)); }      // from one colour to another in steps that look even, and never darker than both
  vec4 rnd(vec2 p) { vec4 q = fract(p.xyxy * vec4(.1031, .1030, .0973, .1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }

  // The bowl. q: where on it, 1 = its rim. 24 rings of round lenses, each one fully on or off. x: lamp light, y: the glass of the dark dots
  vec2 bowl(vec2 q) {
    float rr = length(q) * 24., i = floor(rr), n = i < 1. ? 1. : floor(6.2832 * i + .5), s = .5 * mod(i, 2.);
    float j = floor(atan(q.y, q.x) / 6.2832 * n + s), a = (j + .5 - s) / n * 6.2832;
    vec2 c = i < 1. ? vec2(0.) : vec2(cos(a), sin(a)) * (i + .5) / 24., u = (q - c) * 48.;  // c: the middle of this lens, u: where in the lens
    float d = length(u), w = clamp(fwidth(rr) * 1.6, .06, .9), sharp = uRed * (1. - uAll), size0 = mix(.72, .80, sharp), disc = smoothstep(size0 + w, size0 - w, d), dome = exp(-d * d / .42), R = length(c);
    float man = step(.5, textureLod(uFigure, c * .5 + .5, 2.2).r), all = smoothstep(0., .9, uAll * 1.95 - R) * step(rr, 24.);      // the red fills the bowl from the middle, lens by lens
    float on = mix(man, 1., all) * step(rr, 24.);
    vec4 h = rnd(vec2(i, mod(j, n)) + 7.);
    float w10 = .5 + .5 * cos(6.2832 * (10.07 * uTime + h.z)), slow = .5 + .5 * sin(uTime * (2. + 5. * h.y) + 6.2832 * h.x);      // every dot has its own unsteady contact
    float live = 1. - uCrackle * (.55 * w10 * sqrt(w10) * slow + .45 * smoothstep(.55, 1., slow) * h.w);
    float near = 0.; for (int k = 0; k < 6; k++) { float t = 1.0472 * float(k); near += textureLod(uFigure, (q * .82 + .13 * vec2(cos(t), sin(t))) * .5 + .5, 4.2).r / 6.; }      // a bowl collects light: the lit dots shine on the rim that faces them
    // hollow: every lens faces the middle of the bowl, so its bright point sits elsewhere in each one, and the light opens like a fan to both sides
    vec2 spot = u - clamp((uLook - c * 1.25) * .42, -.4, .4); float size = .05 + .35 * w * w, spark = exp(-dot(spot, spot) / size) * .05 / size * (1. + 6. * w);
    float f = atan(c.y - uLook.y * .16, c.x - uLook.x * .16) - uFan, side = cos(f), wing = pow(abs(side), side > 0. ? 9. : 16.);
    float fan = wing * smoothstep(.0, .10, R) * exp(-pow(R / (side > 0. ? .80 : .56), 3.)) + .9 * exp(-R * R / .0016);
    float slope = dot(c, normalize(vec2(.62, -.78))), hollow = max(mix(1., (.66 + .60 * smoothstep(-.85, .75, slope)) * (.82 + .34 * R * R), uDome), mix(.5, .95, sharp));      // one wall of the bowl faces the light, the other lies in shade
    float bead = mix(1., .72 + .5 * dot(u, -c / max(R, .05)) * smoothstep(0., .3, R), uDome * (1. - .8 * sharp));      // the inner edge of each lens is brighter than the outer
    float late = uRed * sqrt(uRed);                                                       // the golden lenses open only as the green leaves the light, or they would flare up halfway
    float gold = uDome * fan * (spark + .10) * mix(mix(3.2, 3., uRed), 3.2 * pow(72., late), all) + uDome * spark * mix(mix(.35, .9, uRed), .35 * pow(23., late), all);
    float lit = on * disc * live * (mix(.52 + .66 * dome, .30 + .95 * dome, sharp) * hollow * max(bead, .1) + gold);
    float haze = near * mix(.012, .016, uRed) * (1. - all) + .020 * pow(length(q), 3.) * (.55 + .45 * dot(normalize(q + 1e-4), vec2(.6, -.8))) * (.45 + .55 * disc) + all * .055 * hollow;
    float caught = uDome * (1. - on) * disc * (near * (1. - all) * (.05 * max(bead, 0.) + .28 * spark) + .012 * spark * fan);      // dark lenses catch a little of the figure's light, each on its own side
    float beside = textureLod(uFigure, c * .5 + .5, 3.7).r;                                // a pinch of red spills onto the lenses right beside the figure, and into the gaps between its own
    lit += sharp * (1. - all) * step(rr, 24.) * (beside * beside * (.105 * (1. - on) * disc * (.4 + dome) + .016) + .035 * man);
    return vec2(lit + (haze + caught) * mix(1., .22, sharp * (1. - all)), disc * (.35 + .65 * dome + 1.6 * uDome * spark) * (1. - on) * (.45 + .9 * dot(q, q)) * mix(1., hollow, uDome) * (1. - .75 * sharp));
  }

  // the asphalt at p, seen along v, in the light of the studio and of the lamp (e)
  vec3 asphalt(vec2 p, vec3 v, float e) {
    Road r = road(p, v); vec3 lt = texture(uLight, p / 1.4 + .5).rgb; vec2 sq = lt.rg * .875; sq *= sq; vec3 studio = vec3(sq.x, mix(sq.y, sq.x, .66), sq.y); float lamp = pow(lt.b * .0505, 2.);
    vec3 n = normalize(vec3(-r.slope, 1.)), key = normalize(vec3(-1., 1., 1.14));
    vec2 to = -p / max(length(p), 1e-3);                                                  // the lamp's light rakes outward over the stones
    float sd = foot(p), s = max(sd, 0.), rise = clamp(.05 / (s + .04), .14, .8);           // the lamp is tall: close to it its light comes steeply, far out it grazes
    float shadeK = roadShade(r, normalize(key.xy), key.z / length(key.xy)), shadeL = roadShade(r, to, rise);      // stones throw shadows
    float rake = max(.36 - 1.2 * dot(r.slope, to), 0.) * (.62 + .76 * r.h) * (.10 + .90 * shadeL);
    float wet = r.glint * shadeL * .5 * pow(max(dot(n, normalize(normalize(vec3(to, rise)) + v)), 0.), 16.);      // the wet flanks that face the lamp hand its red on
    float seam = 1. - .82 * exp(-sd * sd / 3.5e-5), occ = 1. - .5 * exp(-abs(sd) / .03);    // weight: a dark line under the glass, a soft shadow around it
    float fan = .5 + .5 * cos(360. * s + 2.5 * sin(5. * atan(p.y, p.x)) + 5. * r.h);       // the stacked panes leave fine lines in the light
    float ang = atan(p.y, p.x), side = .58 + .42 * cos(2. * ang - .7) * cos(3. * ang + 1.9);      // not a ring: more on some sides, like light through a real block
    float caustic = smoothstep(-.004, .005, sd) * side * (exp(-s / .046) * (.38 + .62 * fan * fan * fan) + 1.3 * exp(-pow((sd - .0065) / .005, 2.)));
    float nk = max(dot(n, key), 0.) / key.z, half_ = max(dot(n, normalize(key + v)), 0.);
    vec3 c = studio * mix(mix(.34, .62, uGrey), 1., exp(-dot(p, p) / .20)) * occ * (1.05 * r.albedo * nk * r.occ * (.25 + .75 * shadeK) + .05 * r.gloss * pow(half_, 24.) * shadeK
      + r.glint * shadeK * (.10 * pow(half_, 12.) + .3 * pow(half_, 60.)));
    c += film(e * (uPool * lamp * exp(-dot(p, p) / .17) * mix(3., 1.7, uGrey) + uCaustic * caustic * 1.3) * (rake * (.10 + 1.5 * r.tone + .25 * r.h) + .6 * wet));
    float g = max(r.inner.r, r.inner.b);                                                    // the faint stones sink back into the asphalt, the few bright ones stay
    vec3 glow = r.inner * mix(.8, 1.25, smoothstep(.015, .16, g)) * uEmbers * (1. + uWake * (.25 + .75 * uK) * exp(-s / .09));      // stones near the glass wake as the lamp turns orange
    return (c + glow) * seam + .0015;
  }
  // no road, only colour, and the lamp's weight on it. kind: 1 black, 2 deep orange, 3 white
  vec3 plain(float kind, vec2 p, float e) {
    vec3 c = kind > 2.5 ? vec3(.84, .82, .78) : kind > 1.5 ? 1. - exp(-1.05 * DEEP) : vec3(.0032, .0029, .0026);
    float sd = foot(p), under = 1. - .42 * exp(-max(sd + .004, 0.) / .022) - .2 * exp(-max(foot(p - vec2(.02, -.022)), 0.) / .05);
    under = mix(1., under, mix(.3, 1., smoothstep(-.05, -.004, sd)));                       // light falls through the glass: only its edge casts a real shadow
    c *= mix(1., under, smoothstep(.0, .05, c.r));
    return c + film(e * uCaustic * .5 * exp(-max(sd, 0.) / .03) * smoothstep(-.004, .005, sd)) * step(kind, 1.5) * .5;
  }
  vec3 ground(float kind, vec2 straight, vec2 bent, vec3 v, float e, float pane, float vig) { return kind > .5 ? plain(kind, straight, e) : asphalt(bent, v, e) * (1. + .32 * pane) * vig; }

  void main() {
    vec2 p = (gl_FragCoord.xy - .5 * uRes) / uSide + vec2(-.006, -.004) - uOff, uv = p + .5;
    vec3 d = normalize(-uZ + .17632698 * 2. * (p.x * uX + p.y * uY));
    vec2 hit = uEye.xy + d.xy * ((-.0435 - uEye.z) / d.z), straight = hit;                  // where the line of sight meets the ground
    float w = .5 + .5 * cos(6.2832 * (10.07 * uTime - 1.3 * p.y)), dip = 1. - uDip * w * sqrt(w);      // the mains, as a camera sees it
    float e = uE * uSag * dip, outside = uE * pow(uSag * dip, uSpill);                      // e: in the lamp. outside: what the flicker does to the light around it
    vec3 S = vec3(0.), L = vec3(0.), rings = vec3(0.), M = vec3(1.); float pane = 0.;
    float inside = smoothstep(.485, .455, max(abs(p.x), abs(p.y)));
    if (inside > 0.) {
      S = lin(sheet(uStudio, uv).rgb); vec4 f = sheet(uFace, uv), b = sheet(uBend, uv);
      vec2 dots = f.b > .004 ? bowl(f.xy / f.b * 2.) * f.b : vec2(0.);
      rings = 1. - exp(-1.12 * uLamp * inside * K * outside * uEdge * f.a);
      L = 1. - exp(-1.12 * uLamp * inside * (between(K * e, mix(SHARP * 1.3, FULL * 1.05, step(.001, uAll)) * uSag * dip, uRed) * dots.x + K * outside * uEdge * f.a + FULL * uAll * .22 * f.a));
      S = S * mix(1., .55, f.b) + vec3(.0070, .0010, .0018) * dots.y;                        // the dark dots are dark glass
      vec3 t = sheet(uTint, uv).rgb; t *= t; pane = inside * smoothstep(.02, .16, 1. - dot(t, vec3(.3333)));      // where there is glass
      M = mix(M, pow(t, vec3(.45)), inside);                                                // many thin sheets swallow light: lift it a little
      hit += clamp(b.xy / max(b.z, .04), -.5, .5) * inside * smoothstep(.0, .08, b.z);
      S *= inside * uGlassLight * mix(1., .45, smoothstep(-.05, .22, p.x));                  // the studio's stripes on the right, calmer
    }
    float vig = 1. - uVignette * smoothstep(.28, 1.05, length(p) * 2. * uSide / length(uRes));
    vec3 under = ground(uGround, straight, hit, -d, outside, pane, vig);
    if (uMix > 0.) {                                                                        // the next ground grows out of the lamp like light, with a soft edge
      float far = .30 * length(uRes) / uSide, edge = .10 + .35 * uMix, m = smoothstep(-edge, 0., uMix * (far + edge) - max(foot(straight) + .10, 0.));
      if (m > .001) under = mix(under, ground(uNext, straight, hit, -d, outside, pane, vig), m);
    }
    float grain = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) - .5;      // less than one step of colour: keeps slow gradients from banding
    vec3 c = min(S + L + M * under, 1.);
    if (uWide > .5) { vec3 rest = min(S + rings + M * under, 1.); c = mix(TO_P3 * c, min(TO_P3 * rest + max(L - rings, 0.), 1.), uRed); }      // there the signal red is the deepest red the screen has
    color = vec4(enc(c) + grain / 255., 1.);
  }`;

export async function loadLamp(gpu, size) {
  const raw = { nearest: true }, soft = { mips: true };
  const [studio, tint, face, bend, fine, light, figure] = await Promise.all([[`studio-${size}`, soft], [`tint-${size}`, soft], [`face-${size}`, raw], [`bend-${size}`, raw], [`fine-${size}`, raw], ['light', {}], ['figure', soft]].map(([n, o]) => gpu.picture(`img/${n}.webp`, o)));
  const unpack = gpu.program(unpackGLSL), whole = (uHigh, uBend) => gpu.draw(unpack, size, { uHigh, uFineBits: fine, uBend }, { float: true, mips: true });
  const lamp = { uStudio: studio, uTint: tint, uFace: whole(face, 0), uBend: whole(bend, 1), uLight: light, uFigure: figure };
  [face, bend, fine].forEach(gpu.forget);
  return lamp;
}
