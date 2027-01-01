// The large picture at the beginning: every battery is a bar as high as its charge. What it shows
// comes from the actors in fleet.js. The storm, the camera and the three programs are made here.
import { calm, chance } from './stage.js';

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, u) => a + (b - a) * u;
const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };

// ── Shaders ──────────────────────────────────────────────────────────────────

const HEAD = `#version 300 es
precision highp float;
uniform mat4 uView, uProj, uBack;
uniform vec4 uHome[HOMES];   // where a region stands, and how much of it is left after a failure
uniform vec4 uMood[HOMES];   // how far it has burst, its light, how bright its flash is, -
uniform vec4 uFace;          // the face: its middle and size in front of the camera, and its distance
uniform vec2 uShift, uSize, uMouse;
uniform float uMorph, uTime, uPixel, uFlow, uCore;
float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
vec4 seen(vec3 p) { vec4 q = uProj * uView * vec4(p, 1.); q.xy += uShift * q.w * uMorph; return q; }
`;
const BATTERY = `
layout(location=1) in vec4 aSpot;  // beside the middle of its region, the region, a number by chance
layout(location=2) in vec2 aFace;
layout(location=3) in vec3 aNow;   // charge, 1 if it is heard, how much it glows
vec3 stand(out float open) {
  open = smoothstep(aSpot.w * .45, .55 + aSpot.w * .45, uMorph);
  vec4 home = uHome[int(aSpot.z)], mood = uMood[int(aSpot.z)];
  vec3 p = vec3(home.x + aSpot.x * home.w, home.y, home.z + aSpot.y * home.w);
  float a = aSpot.w * 40., far = mood.x * (1.2 + 2.6 * hash(aSpot.w));
  p += vec3(cos(a) * far, mood.x * 3.2 * hash(aSpot.w + 2.) * (1.25 - mood.x), sin(a) * far);
  return p;
}
`;
const BARS = [HEAD + BATTERY + `
layout(location=0) in vec2 aCorner;
out vec4 vInk; out float vUp;
void main() {
  float open; vec3 p = stand(open);
  vec4 mood = uMood[int(aSpot.z)];
  float tall = aNow.x * 1.9 * open * (1. - mood.x);
  vec4 a = seen(p), b = seen(p + vec3(0., tall, 0.));
  vec4 q = mix(a, b, aCorner.y);
  q.x += aCorner.x * max(1.2 * uPixel, 24. * uPixel / q.w) / uSize.x * q.w;
  gl_Position = q; vUp = aCorner.y;
  vec3 base = mix(vec3(.3, .05, .1), vec3(.95, .13, .25), aNow.x);
  vec3 ink = mix(vec3(.2, .2, .23), mix(base * (1. + .25 * aNow.z), vec3(1., .84, .78), aNow.z * aNow.z), aNow.y);
  vInk = vec4(ink, open * mood.y * mix(.25, .8 + .2 * aNow.z, aNow.y) * smoothstep(62., 22., q.w * (uProj[0][0] > uProj[1][1] ? .66 : 1.)));
}`, `#version 300 es
precision highp float; in vec4 vInk; in float vUp; out vec4 o;
void main() { o = vec4(vInk.rgb * vInk.a * (.06 + .94 * vUp * vUp), 1.); }`];
const HEADS = [HEAD + BATTERY + `
out vec4 vInk;
void main() {
  float open; vec3 p = stand(open);
  vec4 mood = uMood[int(aSpot.z)];
  p.y += aNow.x * 1.9 * open * (1. - mood.x);
  // The face stands in front of the camera, breathes, and bleeds a little.
  vec2 f = aFace; float drip = 0.;
  if (aSpot.w > .985 && f.y < -.22) { drip = fract(uTime * .23 + hash(aSpot.w)); f.y -= drip * drip * 1.1; }
  f *= 1. + .012 * sin(uTime * 1.3 + f.y * 5.);
  vec3 face = (uBack * vec4(uFace.xy + f * uFace.z, -uFace.w, 1.)).xyz;
  // On the way it takes a turn.
  float way = open * (1. - open) * 4., a = aSpot.w * TAU_ + uTime * .4;
  vec3 at = mix(face, p, open) + way * vec3(cos(a) * 2.4, 1.4 + 2. * hash(aSpot.w + 5.), sin(a) * 2.4);
  vec4 q = seen(at);
  vec2 from = (q.xy / q.w - uMouse) * vec2(uSize.x / uSize.y, 1.);
  float near = exp(-dot(from, from) * 26.) * (1. - uMorph);
  q.xy += normalize(from + 1e-4) * near * .16 * q.w / vec2(uSize.x / uSize.y, 1.);
  gl_Position = q;
  float big = mix(2.9, 2.1 + 1.6 * aNow.z + 3. * mood.z + 3.4 * mood.x, open);
  gl_PointSize = uPixel * big * mix(uSize.y / uPixel / 820., clamp(26. / q.w, .6, 2.6), open);
  vec3 lit = mix(vec3(1., .3, .36), vec3(1., .95, .9), max(min(1., aNow.z * 1.7), max(mood.z, mood.x)));
  vec3 ink = mix(mix(vec3(.88, .12, .23), vec3(1., .72, .68), near * 1.4 + .25 * step(.93, hash(aSpot.w + 9.))), mix(vec3(.3, .3, .34), lit, max(aNow.y, mood.x)), open);
  vInk = vec4(ink, mix((1. - drip * drip) * .95, mood.y * mix(.5, .9, max(aNow.y, mood.x)) * smoothstep(66., 20., q.w * (uProj[0][0] > uProj[1][1] ? .66 : 1.)), open));
}`.replace('TAU_', '6.2831'), `#version 300 es
precision highp float; in vec4 vInk; out vec4 o;
void main() { float r = length(gl_PointCoord - .5) * 2.; o = vec4(vInk.rgb * vInk.a * smoothstep(1., .55, r), 1.); }`];
// Their messages: a light goes from a battery to its region whenever it has sent one.
const TALK = [HEAD + BATTERY + `
layout(location=4) in float aSent;
uniform float uTalk, uHurry;
out vec4 vInk;
void main() {
  float open; vec3 p = stand(open);
  // The page hears of them five times a second, so they leave spread over that time.
  float u = (uTime - aSent - hash(aSpot.w + 4.) * .2 * (1. - .6 * uHurry)) / mix(.85, .4, uHurry);
  vec4 home = uHome[int(aSpot.z)];
  float w = u * u * (3. - 2. * u);
  vec3 at = mix(p + vec3(0., aNow.x * 1.9, 0.), vec3(home.x, 3.3, home.z), w);
  at.y += .9 * sin(3.1416 * w);
  gl_Position = u > 0. && u < 1. ? seen(at) : vec4(2., 2., 2., 1.);
  gl_PointSize = uPixel * clamp(40. / gl_Position.w, 1., 3.6);
  vInk = vec4(mix(vec3(1., .5, .5), vec3(1., .93, .88), u), uTalk * smoothstep(0., .1, u) * smoothstep(1., .8, u));
}`, HEADS[1]];
// What a region says to the plant, five times a second.
const SUMS = [HEAD + `
uniform float uTalk, uHurry;
out vec4 vInk;
void main() {
  int region = gl_VertexID / 5; float n = float(region);
  float u = fract(uTime + float(gl_VertexID % 5) / 5. + hash(n) * .2);
  vec4 home = uHome[region]; vec4 mood = uMood[region];
  float th = atan(home.z, home.x) + 1.57, w = u * (1. - u) * 1.6;
  vec3 at = mix(vec3(home.x, 3.3, home.z), vec3(0., uCore, 0.), u * u) + w * vec3(cos(th), .9, sin(th));
  gl_Position = mood.x > .01 ? vec4(2., 2., 2., 1.) : seen(at);
  gl_PointSize = uPixel * clamp(120. / gl_Position.w, 2.5, 8.);
  vInk = vec4(vec3(1., .9, .84), uTalk * smoothstep(0., .1, u) * smoothstep(1., .9, u));
}`, HEADS[1]];
// What the batteries give: from each of them to its region, and from there to the plant.
const FLOW = [HEAD + BATTERY + `
out vec4 vInk;
void main() {
  float open; vec3 p = stand(open);
  float on = step(hash(aSpot.w + 3.), uFlow) * aNow.y * step(.985, open);
  float u = fract(uTime * (.16 + .1 * uFlow) + hash(aSpot.w + 7.));
  vec4 home = uHome[int(aSpot.z)];
  vec3 a = p + vec3(0., aNow.x * 1.9, 0.), b = vec3(home.x, 3.1, home.z), c = vec3(0., uCore, 0.);
  float first = smoothstep(0., .4, u), then = smoothstep(.36, 1., u);
  vec3 at = mix(mix(a, b, first), c, then * then);
  float w = then * (1. - then) * 2.2, th = atan(home.z, home.x) + 1.57;
  at += w * vec3(cos(th), .5, sin(th));
  gl_Position = on > 0. ? seen(at) : vec4(2., 2., 2., 1.);
  gl_PointSize = uPixel * clamp(38. / gl_Position.w, .9, 3.4) * (.7 + .7 * uFlow);
  vInk = vec4(mix(vec3(.95, .2, .3), vec3(1., .9, .84), then), .75 * smoothstep(0., .08, u) * (1. - .5 * then) * uMood[int(aSpot.z)].y);
}`, HEADS[1]];
// The storm: clouds that turn around an eye, and rain below them.
const STORM = [HEAD + `
layout(location=1) in vec4 aSpot;
uniform vec4 uStorm;  // where it is, how large, how strong
uniform float uBolt;
out vec4 vInk;
void main() {
  float r = pow(aSpot.x, .62), arm = floor(aSpot.y * 3.) / 3. * 6.2831;
  float th = arm + r * 4.2 + (aSpot.z - .5) * (3.1 - 1.7 * r) - uTime * .7;
  vec3 p = vec3(uStorm.x + cos(th) * r * uStorm.z * 1.25, 4.1 + (aSpot.w - .5) * 1.1 * (1.2 - r) + .8 * r, uStorm.y + sin(th) * r * uStorm.z * 1.25);
  float rain = step(.58, aSpot.w), fall = fract(uTime * (1.1 + aSpot.z) + aSpot.y * 9.);
  if (rain > 0.) p = vec3(uStorm.x + cos(th * 3.) * r * uStorm.z, 4. * (1. - fall), uStorm.y + sin(th * 3.) * r * uStorm.z);
  gl_Position = seen(p);
  gl_PointSize = uPixel * (rain > 0. ? 1.5 : 2.5 + 7. * aSpot.z * aSpot.z) * clamp(28. / gl_Position.w, .6, 2.6);
  vec3 ink = mix(vec3(.5, .52, .6), vec3(1.), uBolt * (1. - .6 * r));
  vInk = vec4(ink, uStorm.w * uMorph * (rain > 0. ? .5 * fall : .13 + .16 * uBolt) * smoothstep(.03, .16, r));
}`, HEADS[1]];
const GLOW = [HEAD + `
layout(location=0) in vec2 aCorner;
uniform vec4 uGlow;  // where, and how large
uniform vec4 uInk;
out vec2 vAt; out vec4 vInk;
void main() { vec4 q = seen(uGlow.xyz); q.xy += aCorner * uGlow.w * vec2(uSize.y / uSize.x, 1.) * uProj[1][1]; gl_Position = q; vAt = aCorner; vInk = uInk; }`, `#version 300 es
precision highp float; in vec2 vAt; in vec4 vInk; out vec4 o;
void main() { float r = length(vAt); o = vec4(vInk.rgb * vInk.a * (exp(-r * r * 7.) + .9 * smoothstep(.27, .24, r)) * smoothstep(1., .7, r), 1.); }`];
const BOLT = [HEAD + `
layout(location=1) in vec3 aAt; uniform float uBolt; out vec4 vInk;
void main() { gl_Position = seen(aAt); vInk = vec4(1., .95, .93, uBolt); }`, `#version 300 es
precision highp float; in vec4 vInk; out vec4 o; void main() { o = vec4(vInk.rgb * vInk.a, 1.); }`];

function program(gl, [vert, frag], homes) {
  const p = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, vert.replaceAll('HOMES', homes)], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('\n'));
  const at = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const name = gl.getActiveUniform(p, i).name.replace('[0]', ''); at[name] = gl.getUniformLocation(p, name); }
  return { p, at };
}

// ── Places ───────────────────────────────────────────────────────────────────

/** The places of a honeycomb that are nearest to the middle. */
function comb(many, wide) {
  const all = [];
  for (let q = -14; q <= 14; q++) for (let r = -14; r <= 14; r++) all.push([wide * (q + r / 2), wide * r * 0.866]);
  return all.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0])).slice(0, many);
}
/** `many` points of the face, between -1 and 1 in height. */
async function face(many) {
  // Drawn from its path: how large a browser takes an SVG without a size to be differs.
  const mark = new DOMParser().parseFromString(await (await fetch('mark.svg')).text(), 'image/svg+xml');
  const [left, top, wide, tall] = mark.documentElement.getAttribute('viewBox').split(' ').map(Number);
  const H = 640, W = Math.round((H * wide) / tall);
  const g = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true });
  g.setTransform(H / tall, 0, 0, H / tall, (-left * H) / tall, (-top * H) / tall);
  for (const path of mark.querySelectorAll('path')) g.fill(new Path2D(path.getAttribute('d')), 'evenodd');
  const px = g.getImageData(0, 0, W, H).data, at = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[4 * (y * W + x) + 3] > 128) at.push(y * W + x);
  const out = [];
  for (let i = 0; i < many; i++) { const s = at[Math.floor(((i + Math.random()) / many) * at.length)]; out.push([((s % W) + Math.random() - W / 2) / (H / 2), (H / 2 - Math.floor(s / W) - Math.random()) / (H / 2)]); }
  return out;
}

// ── The camera ───────────────────────────────────────────────────────────────

function look(yaw, pitch, far, up) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const eye = [sy * cp * far, up + sp * far, cy * cp * far];
  const x = [cy, 0, -sy], z = [sy * cp, sp, cy * cp], y = [-sy * sp, cp, -cy * sp];
  const t = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
  return { eye, x, y, z,
    view: new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, t(x), t(y), t(z), 1]),
    back: new Float32Array([...x, 0, ...y, 0, ...z, 0, ...eye, 1]) };
}

/** The chapters, in the order of the page. */
const FACE = 0, FLEET = 1, TALKS = 2, STORMS = 3, SILENT = 4, FAILS = 5, PLANT = 6, CLUSTER = 7;
/** What the camera does in each chapter: its turn, its height as an angle, its distance, where it looks. */
const SHOTS = [
  { yaw: -0.5, pitch: 0.5, far: 27, up: 1 },     // the face, which stands in front of it
  { yaw: 0.0, pitch: 0.5, far: 31, up: 0 },   // all batteries
  { yaw: 0.3, pitch: 0.34, far: 25, up: 2.2 },   // their messages
  { yaw: 0.55, pitch: 0.4, far: 28, up: 1.6 },  // the storm
  { yaw: 1.15, pitch: 0.62, far: 28, up: 0.8 },  // silence
  { yaw: 1.7, pitch: 0.6, far: 22, up: 0.4 },   // a region fails
  { yaw: 2.3, pitch: 0.3, far: 30, up: 3.4 },   // the plant
  { yaw: TAU / 2, pitch: 0.8, far: 34, up: 0 }, // three programs
];

export async function grid(story) {
  const canvas = story.querySelector('.sky');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no WebGL');
  const small = matchMedia('(max-width: 52rem)').matches || (navigator.hardwareConcurrency ?? 8) < 4;
  const R = 100, E = small ? 100 : 250, N = R * E;
  document.querySelectorAll('[data-many-actors]').forEach((x) => { x.textContent = N.toLocaleString('en-US'); });

  const chapters = [...story.querySelectorAll('.chapter')];
  const homes = comb(R, 1.92).map(([x, z], i) => [x + 0.22 * (chance(i, 71) - 0.5), z + 0.22 * (chance(i, 72) - 0.5)]);

  // Each battery beside the middle of its region.
  const spot = new Float32Array(4 * N), now = new Float32Array(3 * N), want = new Float32Array(N), sent = new Float32Array(N).fill(-9), odd = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const k = i % E, r = 0.9 * Math.sqrt((k + 0.5) / E), th = k * 2.39996 + chance(Math.floor(i / E), 73) * TAU;
    spot.set([r * Math.cos(th), r * Math.sin(th), Math.floor(i / E), Math.random()], 4 * i);
  }
  const X = (i) => homes[spot[4 * i + 2]][0] + spot[4 * i], Z = (i) => homes[spot[4 * i + 2]][1] + spot[4 * i + 1];
  // A battery goes to the part of the face that is on its side, so that the crowd opens like a hand.
  const pixels = await face(N), turn = (x, y) => Math.atan2(y, x), faces = new Float32Array(2 * N);
  const order = Array.from({ length: N }, (_, i) => i).sort((a, b) => turn(X(a), -Z(a)) - turn(X(b), -Z(b)));
  pixels.sort((a, b) => turn(...a) - turn(...b)).forEach((p, i) => faces.set(p, 2 * order[i]));

  const prog = Object.fromEntries(Object.entries({ bars: BARS, heads: HEADS, flow: FLOW, talk: TALK, sums: SUMS, storm: STORM, glow: GLOW, bolt: BOLT }).map(([n, s]) => [n, program(gl, s, R)]));
  const buffer = (data, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); return b; };
  const bSpot = buffer(spot), bFace = buffer(faces), bNow = buffer(now, gl.DYNAMIC_DRAW), bSent = buffer(sent, gl.DYNAMIC_DRAW);
  const array = (parts) => {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    for (const [at, b, size, each] of parts) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(at, each); }
    return v;
  };
  const vBars = array([[0, buffer(new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1])), 2, 0], [1, bSpot, 4, 1], [2, bFace, 2, 1], [3, bNow, 3, 1]]);
  const vHeads = array([[1, bSpot, 4, 0], [2, bFace, 2, 0], [3, bNow, 3, 0]]);
  const vTalk = array([[1, bSpot, 4, 0], [2, bFace, 2, 0], [3, bNow, 3, 0], [4, bSent, 1, 0]]), vNone = array([]);
  const CLOUD = small ? 7000 : 18000;
  const vStorm = array([[1, buffer(Float32Array.from({ length: 4 * CLOUD }, Math.random)), 4, 0]]);
  const vGlow = array([[0, buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), 2, 0]]);
  const bBolt = buffer(new Float32Array(3 * 40), gl.DYNAMIC_DRAW), vBolt = array([[1, bBolt, 3, 0]]);

  // ── The actors ──
  const fleet = new Worker(new URL('fleet.js', import.meta.url), { type: 'module' });
  const heardOut = story.querySelector('[data-heard]'), powerOut = story.querySelectorAll('[data-power]');
  const gotOut = story.querySelectorAll('[data-got]');
  const rateOut = story.querySelectorAll('[data-rate]'), rushButton = story.querySelector('[data-rush]'), rushOut = story.querySelector('[data-rushed]');
  let kw = 0, heard = 0, rate = 0, paced = 0, hurry = 0, rushing = false, fresh = false, shown = 0, got = 0, counted = 0;
  const wayOut = story.querySelector('[data-way]');
  fleet.onmessage = ({ data }) => {
    if (data.failed) { document.documentElement.classList.add('no-live'); return; }
    if (data.rushed) { rushed(data.rushed); return; }
    for (let i = 0; i < N; i++) {
      const x = data.seen[i], bit = x >> 11;
      want[i] = x & 2047;
      if (x && bit !== odd[i]) { odd[i] = bit; sent[i] = time; fresh = true; }
    }
    if (data.home && data.home.number === picked) tag.tell(data.home);
    // Every battery reports once a second, and full speed is counted by the clock.
    rate = data.rate || rate;
    heard = data.heard; kw = data.kw; got = data.got;
    story.classList.add('alive');
    heardOut.textContent = heard.toLocaleString('en-US');
    if (calm.matches) wake();
  };
  fleet.postMessage({ open: [R, E] });
  /** All of them as fast as they can, for four seconds. */
  rushButton.addEventListener('click', () => { rushing = true; rushButton.disabled = true; rushButton.textContent = 'Counting …'; rushOut.textContent = ''; fleet.postMessage({ rush: true }); wake(); });
  function rushed(n) {
    rushing = false; rushButton.disabled = false; rushButton.textContent = 'Once more';
    rushOut.textContent = `Your browser: ${(Math.round(n / 1000) * 1000).toLocaleString('en-US')} messages a second.`;
  }

  // One battery can be asked.
  let picked = -1;
  const tag = {
    el: story.querySelector('.tag'),
    tell({ number, charge, got }) {
      this.el.querySelector('b').textContent = `Battery ${(number + 1).toLocaleString('en-US')}`;
      this.el.querySelector('[data-charge]').textContent = `${Math.round(charge / 10)} % full`;
      this.el.querySelector('[data-sent]').textContent = `${got.toLocaleString('en-US')} ${got === 1 ? 'message' : 'messages'} sent to region ${Math.floor(number / E) + 1}`;
      this.el.hidden = false;
    },
    /** Beside its battery, wherever the camera goes. */
    place() {
      if (picked < 0) return;
      const at = onScreen(picked);
      const box = this.el.firstElementChild, room = canvas.clientWidth - 8 - at[0] - 30 - box.offsetWidth;
      this.el.style.transform = `translate(${at[0]}px, ${at[1]}px)`;
      box.style.transform = `translateX(${Math.min(0, room)}px)`;
    },
  };
  function pick(i) { picked = i; if (i < 0) tag.el.hidden = true; fleet.postMessage({ ask: i }); wake(); }
  /** Where the top of a battery is in the window, in pixels. */
  function onScreen(i) {
    const a = [X(i), now[3 * i] * 1.9, Z(i)], v = cam.view;
    const e = [0, 1, 2].map((r) => v[r] * a[0] + v[4 + r] * a[1] + v[8 + r] * a[2] + v[12 + r]);
    return [((proj[0] * e[0]) / -e[2] + shift[0] + 1) / 2 * canvas.clientWidth, (1 - (proj[5] * e[1]) / -e[2] - shift[1]) / 2 * canvas.clientHeight];
  }
  function nearest(x, y) {
    let best = -1, far = 40 ** 2;
    for (let i = 0; i < N; i++) { const [a, b] = onScreen(i), d = (a - x) ** 2 + (b - y) ** 2; if (d < far) { far = d; best = i; } }
    return best;
  }
  const LIVE = 0, FILL = 1, GIVE = 2, CUT = 3, BACK = 4, BREAK = 5;
  const tell = (list, what) => { if (list.length) fleet.postMessage({ tell: list, what }); };
  const command = (list, what) => fleet.postMessage({ order: list, what });

  // ── What happens ──
  const mood = Array.from({ length: R }, () => ({ burst: 0, light: 1, flash: 0, broke: -1e9 }));
  const storm = { x: -9, z: 5, to: null, size: 3.7, power: 0, bolt: 0, next: 2 };
  const under = new Uint8Array(N), since = new Float32Array(N);
  let chapter = 0, f = 0, time = 0, last = 0, giving = false, wave = -1, idle = 0, broken = 0;

  /** Who is below the storm is told to fill up, or loses its line. */
  function strike() {
    const what = chapter === STORMS ? 1 : chapter === SILENT ? 2 : 0, to = [[], [], [], [], []];
    for (let i = 0; i < N; i++) {
      const inside = what && storm.power > 0.4 && (X(i) - storm.x) ** 2 + (Z(i) - storm.z) ** 2 < storm.size ** 2;
      const is = inside ? what : 0;
      if (is === under[i]) { if (is) since[i] = time; continue; }
      if (!is && what && time - since[i] < (what === 1 ? 5 : 2.2)) continue;
      if (under[i] === 1) to[LIVE].push(i); else if (under[i] === 2) to[BACK].push(i);
      if (is === 1) to[FILL].push(i); else if (is === 2) to[CUT].push(i);
      under[i] = is; since[i] = time;
    }
    // First what ends, then what begins.
    for (const w of [LIVE, BACK, FILL, CUT]) tell(to[w], w);
  }
  const giveButton = story.querySelector('[data-give]');
  function give(on) {
    if (giving === on) return;
    giving = on; wave = 0;
    giveButton.textContent = on ? 'Enough for today' : 'Give to the grid';
  }
  function fail(i) {
    if (time - mood[i].broke < 3) return;
    mood[i].broke = time; broken = i;
    command([i], BREAK);
    if (calm.matches) wake();
  }

  // Three programs share the regions. Killing one of them is only drawn.
  const nodes = [true, true, true], buttons = [...story.querySelectorAll('[data-node]')], on = homes.map((_, i) => i % 3);
  const middle = (n) => { const th = (TAU * n) / 3 + 0.52; return [7.6 * Math.cos(th), 7.6 * Math.sin(th)]; };
  let seats = [], dead = -1, moved = homes.map(() => -1e9);
  function sit(late) {
    const places = comb(R, 1.36), next = [0, 0, 0];
    seats = on.map((n, i) => { const [x, z] = places[next[n]++], [mx, mz] = middle(n); const at = [mx + x, mz + z]; if (seats[i] && Math.hypot(at[0] - seats[i][0], at[1] - seats[i][1]) > 0.1) moved[i] = time + (late ? 0.5 * Math.random() : 0); return at; });
  }
  sit();
  const from = seats.map((s) => [...s]);
  const says = story.querySelector('[data-says]');
  function flip(n) {
    if (dead >= 0 && dead !== n) flip(dead);
    nodes[n] = !nodes[n]; dead = nodes[n] ? -1 : n;
    buttons.forEach((b, i) => { b.textContent = nodes[i] ? `Kill program ${i + 1}` : `Start program ${i + 1}`; });
    says.textContent = nodes[n] ? 'It has joined again and takes its share.' : 'Killed. The others take over its regions.';
    const share = () => {
      const up = [0, 1, 2].filter((x) => nodes[x]), most = Math.ceil(R / up.length), has = [0, 0, 0], free = [];
      on.forEach((x, i) => { if (nodes[x] && has[x] < most) has[x]++; else free.push(i); });
      for (const i of free) { const to = up.reduce((x, y) => (has[y] < has[x] ? y : x)); on[i] = to; has[to]++; }
      seats.forEach((s, i) => { from[i] = here(i); });
      sit(true); wake();
    };
    if (nodes[n]) share(); else setTimeout(() => { if (!nodes[n]) share(); }, 1500);
    wake();
  }
  const here = (i) => { const u = calm.matches ? 1 : smooth(0, 1.5, time - moved[i]); return [mix(from[i][0], seats[i][0], u), mix(from[i][1], seats[i][1], u), Math.sin(Math.PI * u) * 3]; };
  buttons.forEach((b, n) => b.addEventListener('click', () => flip(n)));
  giveButton.addEventListener('click', () => { give(!giving); wake(); });
  story.querySelector('[data-break]').addEventListener('click', () => fail(Math.floor(Math.random() * 40)));

  // ── Drawing ──
  let cam = look(0, 0.4, 20, 0), proj = new Float32Array(16), shift = [0, 0], W = 1, H = 1, pixel = 1, running = false, inView = true;
  const mouse = [9, 9];
  const shot = { ...SHOTS[0] };
  function fit() {
    pixel = Math.min(devicePixelRatio || 1, small ? 2 : 1.75);
    W = canvas.width = Math.round(canvas.clientWidth * pixel); H = canvas.height = Math.round(canvas.clientHeight * pixel);
    wake();
  }
  /** Which chapter is in the middle of the window, with what is between two of them. */
  function place() {
    const mid = innerHeight / 2, at = chapters.map((c) => { const r = c.getBoundingClientRect(); return r.top + r.height / 2; });
    let i = 0;
    while (i < at.length - 1 && at[i + 1] <= mid) i++;
    if (i === at.length - 1 || at[0] > mid) return i;
    return i + smooth(0.22, 0.78, (mid - at[i]) / (at[i + 1] - at[i]));
  }
  /** Where the pointer touches the ground. */
  function ground(e) {
    const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 2 - 1 - shift[0], y = 1 - ((e.clientY - r.top) / r.height) * 2 - shift[1];
    const a = x / proj[0], b = y / proj[5], d = [0, 1, 2].map((k) => cam.x[k] * a + cam.y[k] * b - cam.z[k]);
    if (d[1] > -0.02) return null;
    const t = -cam.eye[1] / d[1];
    return [cam.eye[0] + d[0] * t, cam.eye[2] + d[2] * t];
  }
  story.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse[0] = ((e.clientX - r.left) / r.width) * 2 - 1; mouse[1] = 1 - ((e.clientY - r.top) / r.height) * 2;
    if (chapter === STORMS || chapter === SILENT) { const p = ground(e); if (p && Math.hypot(...p) < 15) { storm.to = p; idle = time; } }
  });
  story.addEventListener('pointerleave', () => { mouse[0] = mouse[1] = 9; });
  story.addEventListener('click', (e) => {
    if (e.target.closest('button, a')) return;
    if (chapter === FLEET || chapter === TALKS) { const r = canvas.getBoundingClientRect(); pick(nearest(e.clientX - r.left, e.clientY - r.top)); return; }
    const p = ground(e);
    if (!p) return;
    if (chapter === STORMS || chapter === SILENT) { storm.to = p; idle = time; }
    if (chapter !== FAILS) return;
    const i = homes.reduce((best, h, k) => (Math.hypot(h[0] - p[0], h[1] - p[1]) < Math.hypot(homes[best][0] - p[0], homes[best][1] - p[1]) ? k : best), 0);
    if (Math.hypot(homes[i][0] - p[0], homes[i][1] - p[1]) < 1.4) fail(i);
  });

  function enter(to) {
    const was = chapter;
    chapter = to;
    chapters.forEach((c, i) => c.classList.toggle('here', i === to));
    story.dataset.at = to;
    if (to !== FLEET && to !== TALKS && picked >= 0) pick(-1);
    if (to === PLANT && was !== PLANT) give(true);
    if (was === PLANT && to !== PLANT) give(false);
    if (to === FAILS && !calm.matches) setTimeout(() => { if (chapter === FAILS) fail(12); }, 900);
    if (to === CLUSTER && dead < 0 && !calm.matches) setTimeout(() => { if (chapter === CLUSTER && dead < 0) flip(0); }, 1600);
  }

  let struck = 0;
  function step(dt) {
    const still = calm.matches;
    time += dt;
    const goal = place();
    f = still ? goal : mix(f, goal, 1 - Math.exp(-dt * 5));
    const near = Math.round(goal);
    if (near !== chapter) enter(near);

    // The storm
    const wants = chapter === STORMS || chapter === SILENT ? 1 : 0;
    storm.power = still ? wants : mix(storm.power, wants, 1 - Math.exp(-dt * 1.8));
    const goalAt = still ? storm.to ?? [1, 1] : storm.to && time - idle < 6 ? storm.to : [5.5 * Math.sin(time * 0.24 + 4), 4.5 * Math.sin(time * 0.37)];
    const pull = still ? 1 : 1 - Math.exp(-dt * 1.5);
    storm.x = mix(storm.x, goalAt[0], pull); storm.z = mix(storm.z, goalAt[1], pull);
    storm.bolt *= Math.exp(-dt * 7);
    if (!still && storm.power > 0.6 && time > storm.next) { storm.next = time + 0.7 + 2.6 * Math.random(); storm.bolt = 1; lightning(); }
    if (time - struck > 0.12 || still) { struck = time; strike(); }

    // The order to give runs through the plant from the middle outwards.
    if (wave >= 0) {
      const to = Math.min(R, still ? R : Math.ceil(wave + dt * 75)), list = [];
      for (let i = Math.floor(wave); i < to; i++) { list.push(i); mood[i].flash = still ? 0 : 1; }
      command(list, giving ? GIVE : LIVE);
      wave = to >= R ? -1 : to;
    }
    shown = still ? kw : mix(shown, kw, 1 - Math.exp(-dt * 4));
    // The count runs between two reports, and never ahead of them.
    counted = still ? got : Math.min(got, mix(counted, got, 1 - Math.exp(-dt * 6)));
    gotOut.forEach((p) => { p.textContent = Math.floor(counted).toLocaleString('en-US'); });
    paced = still || Math.abs(rate - paced) < 1 ? rate : mix(paced, rate, 1 - Math.exp(-dt * 6));
    rateOut.forEach((p) => { p.textContent = (rushing ? Math.round(paced / 1000) * 1000 : Math.round(paced)).toLocaleString('en-US'); });
    hurry = still ? 0 : mix(hurry, rushing ? 1 : 0, 1 - Math.exp(-dt * 4));
    // Homes that fill up take more than the others give.
    powerOut.forEach((p) => { p.textContent = Math.abs(shown / 1000).toFixed(1); });
    wayOut.textContent = shown < 0 ? 'from the grid' : 'to the grid';

    const soft = still ? 1 : 1 - Math.exp(-dt * 5);
    for (const [i, m] of mood.entries()) {
      const t = time - m.broke;
      m.burst = t < 2.1 ? smooth(0, 0.35, t) * (1 - smooth(1.6, 2.1, t)) : 0;
      m.flash = Math.max(m.flash * Math.exp(-dt * 3), t < 2.6 && t > 1.9 ? 1 - (t - 1.9) / 0.7 : 0);
      const light = f > CLUSTER - 0.5 && !nodes[on[i]] ? 0.13 : 1;
      m.light = still ? light : mix(m.light, light, 1 - Math.exp(-dt * 6));
    }
    for (let i = 0; i < N; i++) {
      const w = want[i], a = 3 * i;
      now[a] += ((w ? (w - 1) / 1000 : 0.02) - now[a]) * soft;
      now[a + 1] += ((w || f < 0.9 ? 1 : 0) - now[a + 1]) * soft;
      const hot = under[i] === 1 ? 1 : giving && w > 210 ? 0.42 : 0;
      now[a + 2] += (hot - now[a + 2]) * soft * 0.6;
    }
  }
  function lightning() {
    const at = [], x = storm.x + (Math.random() - 0.5) * storm.size, z = storm.z + (Math.random() - 0.5) * storm.size;
    for (let i = 0; i < 40; i++) { const u = i / 39, j = 0.34 * Math.sin(Math.PI * u); at.push(x + j * (Math.random() - 0.5) * 2, 4.3 * (1 - u), z + j * (Math.random() - 0.5) * 2); }
    gl.bindBuffer(gl.ARRAY_BUFFER, bBolt); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(at));
  }

  const uHome = new Float32Array(4 * R), uMood = new Float32Array(4 * R);
  function draw() {
    const i = Math.min(SHOTS.length - 2, Math.floor(f)), u = f - i, a = SHOTS[i], b = SHOTS[i + 1];
    for (const key of ['yaw', 'pitch', 'far', 'up']) shot[key] = mix(a[key], b[key], u);
    const tall = H > W, morph = smooth(0.12, 0.95, f);
    const sway = calm.matches ? 0 : 0.09 * Math.sin(time * 0.13);
    cam = look(shot.yaw + sway, shot.pitch + (tall ? 0.16 : 0), shot.far * (tall ? 1.42 + 0.25 * (1 - Math.min(1, Math.abs(f - TALKS))) : 1), shot.up);
    const late = smooth(6.4, 6.9, f), lens = (tall ? mix(1, 0.72, late) : 1) / Math.tan(0.36);
    proj = new Float32Array([(lens * H) / W, 0, 0, 0, 0, lens, 0, 0, 0, 0, -1.0033, -1, 0, 0, -0.4007, 0]);
    shift = tall ? [0, mix(0.3 + 0.1 * (1 - Math.min(1, Math.abs(f - TALKS))), 0.46, late)] : [mix(mix(0.3, 0.4, smooth(1, 2, f) * (1 - smooth(2, 3, f))), 0.34, late) * morph, 0.02];
    // Three programs
    const three = smooth(6.15, 6.85, f);
    for (let r = 0; r < R; r++) {
      const [x, z] = homes[r], s = here(r), m = mood[r];
      uHome.set([mix(x, s[0], three), s[2] * three + 2.5 * Math.sin(Math.PI * three) * chance(r, 75), mix(z, s[1], three), mix(1, 0.66, three)], 4 * r);
      uMood.set([m.burst, m.light, m.flash, 0], 4 * r);
    }
    const faceTall = tall ? 2.35 : 3.6, D = 10, half = D / lens, side = (half * W) / H;
    const uFace = tall ? [0, half * 0.44, faceTall * 0.6, D] : [side * 0.48, -half * 0.03, faceTall * 0.8, D];
    const flow = f < 5.2 ? 0 : mix(0, giving ? 1 : 0.1, smooth(5.3, 6, f)) * (1 - three);

    // The messages are always there, and brightest where the page speaks of them.
    const talk = calm.matches ? 0 : mix(0.3, 1, smooth(1.3, 2, f) * (1 - smooth(2.1, 2.7, f))) * smooth(0.95, 1.3, f) * (1 - smooth(5.2, 5.8, f));

    gl.viewport(0, 0, W, H);
    gl.clearColor(0.043, 0.043, 0.051, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindBuffer(gl.ARRAY_BUFFER, bNow); gl.bufferSubData(gl.ARRAY_BUFFER, 0, now);
    const use = ({ p, at }) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(at.uView, false, cam.view); gl.uniformMatrix4fv(at.uProj, false, proj);
      if (at.uBack) gl.uniformMatrix4fv(at.uBack, false, cam.back);
      if (at.uHome) gl.uniform4fv(at.uHome, uHome);
      if (at.uMood) gl.uniform4fv(at.uMood, uMood);
      if (at.uFace) gl.uniform4f(at.uFace, ...uFace);
      if (at.uShift) gl.uniform2f(at.uShift, ...shift);
      if (at.uSize) gl.uniform2f(at.uSize, W, H);
      if (at.uMouse) gl.uniform2f(at.uMouse, ...(calm.matches ? [9, 9] : mouse));
      if (at.uMorph) gl.uniform1f(at.uMorph, morph);
      if (at.uTime) gl.uniform1f(at.uTime, time);
      if (at.uPixel) gl.uniform1f(at.uPixel, pixel);
      if (at.uFlow) gl.uniform1f(at.uFlow, flow);
      if (at.uTalk) gl.uniform1f(at.uTalk, talk);
      if (at.uHurry) gl.uniform1f(at.uHurry, hurry);
      if (at.uCore) gl.uniform1f(at.uCore, 7);
      if (at.uStorm) gl.uniform4f(at.uStorm, storm.x, storm.z, storm.size, storm.power);
      if (at.uBolt) gl.uniform1f(at.uBolt, storm.bolt);
      return at;
    };
    // The brightest wins, so that a crowd stays red. What is in the air adds up.
    gl.blendEquation(gl.MAX);
    if (morph > 0) { use(prog.bars); gl.bindVertexArray(vBars); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N); }
    use(prog.heads); gl.bindVertexArray(vHeads); gl.drawArrays(gl.POINTS, 0, N);
    gl.blendEquation(gl.FUNC_ADD);
    if (talk > 0) {
      if (fresh) { fresh = false; gl.bindBuffer(gl.ARRAY_BUFFER, bSent); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sent); }
      use(prog.talk); gl.bindVertexArray(vTalk); gl.drawArrays(gl.POINTS, 0, N);
      use(prog.sums); gl.bindVertexArray(vNone); gl.drawArrays(gl.POINTS, 0, 5 * R);
      gl.bindVertexArray(vHeads);
    }
    if (flow > 0) { use(prog.flow); gl.drawArrays(gl.POINTS, 0, N); }
    if (storm.power > 0.02) {
      use(prog.storm); gl.bindVertexArray(vStorm); gl.drawArrays(gl.POINTS, 0, CLOUD);
      if (storm.bolt > 0.05) { use(prog.bolt); gl.bindVertexArray(vBolt); gl.drawArrays(gl.LINE_STRIP, 0, 40); }
    }
    const core = Math.max(smooth(5.4, 6, f), 0.3 * smooth(1.3, 2, f) * (1 - smooth(2.1, 2.7, f))) * (1 - three);
    if (core > 0) {
      const at = use(prog.glow); gl.bindVertexArray(vGlow);
      gl.uniform4f(at.uGlow, 0, 7, 0, core * (2.6 + 3.6 * clamp(shown / (N * 3.4)) + (calm.matches ? 0 : 0.12 * Math.sin(time * 6)))); gl.uniform4f(at.uInk, 0.86, 0.12, 0.23, 0.95 * core);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
  function frame(t) {
    const dt = clamp((t - last) / 1000, 0, 0.05);
    last = t;
    step(dt); draw(); tag.place();
    if (running && !calm.matches) requestAnimationFrame(frame); else running = false;
  }
  function wake() { if (running || !inView || document.hidden) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
  const seen = () => { fleet.postMessage({ run: inView && !document.hidden }); if (inView && !document.hidden) wake(); else running = false; };
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; seen(); }).observe(story);
  document.addEventListener('visibilitychange', seen);
  if (calm.matches) addEventListener('scroll', wake, { passive: true });
  new ResizeObserver(fit).observe(canvas);
  enter(0); f = place(); fit();
}
