// Draws the scenes: the same cut paper as in docs/film/main.blood, on a canvas.

export const ink = { ground: '#0b0b0d', red: '#dc1f3a', paper: '#e8e6e3', white: '#fff', grey: '#969496', faint: '#4a494e', wine: '#5c101e' };
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

const TAU = Math.PI * 2;
const clamp = (u) => Math.min(1, Math.max(0, u));
export const mix = (a, b, u) => a + (b - a) * u;
export const ease = { in: (u) => u * u, out: (u) => 1 - (1 - u) ** 3, both: (u) => u * u * (3 - 2 * u), line: (u) => u };

/** A number between 0 and 1 that is always the same for the same two. */
export function chance(a, b) {
  const x = Math.sin(a * 12.9898 + b * 78.233 + 1.7) * 437.5453;
  return x - Math.floor(x);
}

const DROP = [[.115, -.313], [.033, -.502], [.007, -.485], [-.277, .081], [-.303, .15], [-.309, .215], [-.296, .28], [-.27, .342], [-.231, .401], [-.182, .446], [-.121, .476], [-.052, .495], [.02, .498], [.091, .485], [.156, .463], [.218, .424], [.27, .368], [.309, .306], [.336, .241], [.345, .176], [.336, .114], [.309, .049]];

/** A canvas with its own time, which stands still while nobody can see it. */
export class Stage {
  /** `wide` and `narrow` are [width, height] in the units that the scene draws in. */
  constructor(canvas, scene, { wide, narrow = wide }) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.scene = scene;
    this.sizes = { wide, narrow };
    this.t = 0;
    this.jobs = [];
    this.motes = [];
    this.hits = new Map();
    this.seen = false;
    // The first call comes at once, but after the scene has its variables.
    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver(([e]) => this.show(e.isIntersecting), { threshold: 0.3 }).observe(canvas);
  }
  resize() {
    const css = this.canvas.clientWidth || 300;
    this.narrow = css < 620 && this.sizes.narrow !== this.sizes.wide;
    [this.w, this.h] = this.narrow ? this.sizes.narrow : this.sizes.wide;
    this.canvas.style.aspectRatio = `${this.w} / ${this.h}`;
    const dots = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(css * dots);
    this.canvas.height = Math.round((css * dots * this.h) / this.w);
    this.scale = this.canvas.width / this.w;
    this.paint();
  }
  show(on) {
    this.seen = on;
    if (!on) return;
    if (!this.begun) { this.begun = true; this.scene.begin?.(!calm.matches); }
    this.wake();
  }
  /** Something has changed or will. Without this the stage rests. */
  wake() {
    if (this.running || !this.seen) return;
    this.running = true;
    let last = performance.now();
    const frame = (now) => {
      // The first frame can be older than the call that asked for it.
      const dt = Math.min(Math.max(now - last, 0), 50);
      last = now;
      this.t += dt;
      const due = this.jobs.filter((j) => j.at <= this.t);
      this.jobs = this.jobs.filter((j) => j.at > this.t);
      for (const j of due) j.fn();
      // Whoever arrives can send the next one.
      const home = this.motes.filter((m) => m.at + m.ms <= this.t);
      this.motes = this.motes.filter((m) => m.at + m.ms > this.t);
      for (const m of home) m.done?.();
      const more = this.scene.pass?.(dt);
      this.paint();
      this.running = this.seen && (more || this.jobs.length > 0 || this.motes.length > 0 || [...this.hits.values()].some((h) => this.t - h < 400));
      if (this.running) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  paint() {
    if (!this.scale) return;
    const { g } = this;
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    this.scene.draw(this);
    for (const m of this.motes) {
      const u = m.ease(clamp((this.t - m.at) / m.ms));
      const x = mix(m.from[0], m.to[0], u), y = mix(m.from[1], m.to[1], u);
      this.drop(x, y, m.size, m.turn, m.ink);
      if (m.says) this.mono(m.says, x, y - m.size * 0.85, 19, ink.paper);
    }
  }
  after(ms, fn) { this.jobs.push({ at: this.t + ms, fn }); this.wake(); }
  /** Forgets everything that is planned or on its way. */
  clear() { this.jobs = []; this.motes = []; }
  /** Sends a drop from one place to another. */
  fly(from, to, ms, o = {}) {
    const turn = Math.atan2(to[1] - from[1], to[0] - from[0]) - Math.PI / 2;
    this.motes.push({ from, to, ms, at: this.t, ease: ease.both, size: 42, ink: ink.paper, turn, ...o });
    this.wake();
  }
  hit(what) { this.hits.set(what, this.t); this.wake(); }
  /** One at the moment of a hit, then quickly nothing. */
  thump(what) {
    const u = (this.t - (this.hits.get(what) ?? -1e9)) / 320;
    return u >= 0 && u < 1 ? (1 - u) ** 2 : 0;
  }

  shape(points, fill, alpha = 1) {
    const { g } = this;
    g.globalAlpha = clamp(alpha);
    g.fillStyle = fill;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  }
  /** A disc cut by hand. `cut` says which one of them it is. */
  disc(x, y, r, cut, fill, alpha) {
    if (r <= 0.2) return;
    const edge = [];
    for (let i = 0; i < 30; i++) {
      const th = (TAU * (i + 0.35 * chance(i, cut))) / 30;
      const rr = r * (0.955 + 0.075 * chance(i + 40, cut));
      edge.push([x + rr * Math.cos(th), y + rr * Math.sin(th)]);
    }
    this.shape(edge, fill, alpha);
  }
  /** The disc in nine pieces, `out` from 0 to 1. */
  shards(x, y, r, out, fill) {
    for (let i = 0; i < 9; i++) {
      const a = (TAU * i) / 9, b = (TAU * (i + 1)) / 9, m = (a + b) / 2;
      const far = out * (34 + 34 * chance(i, 21)), s = r * (1 - 0.34 * out);
      const cx = x + far * Math.cos(m), cy = y + far * 0.8 * Math.sin(m);
      this.shape([[cx, cy], ...[a, m, b].map((th) => [cx + s * Math.cos(th), cy + s * Math.sin(th)])], fill);
    }
  }
  square(x, y, r, fill) { this.shape([[x - r, y - r * 0.97], [x + r * 0.98, y - r], [x + r, y + r * 0.98], [x - r * 0.97, y + r]], fill); }
  /** A ticket with a notch on both sides. */
  ticket(x, y, size, says) {
    const w = 46 * size, h = 21 * size, n = 7 * size;
    this.shape([[x - w, y - h], [x + w * 0.98, y - h * 1.05], [x + w, y - n], [x + w - n, y], [x + w, y + n], [x + w * 0.99, y + h], [x - w * 0.98, y + h * 1.05], [x - w, y + n], [x - w + n, y], [x - w, y - n]], ink.red);
    this.mono(says, x, y, 15 * size, ink.white);
  }
  /** A drop `h` high whose tip points away from where it goes. `turn` 0 falls. */
  drop(x, y, h, turn, fill, alpha) {
    const c = Math.cos(turn), s = Math.sin(turn);
    this.shape(DROP.map(([a, b]) => [x + h * (a * c - b * s), y + h * (a * s + b * c)]), fill, alpha);
  }
  line(a, b, width, color, alpha = 1) {
    const { g } = this;
    g.globalAlpha = clamp(alpha);
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
    g.globalAlpha = 1;
  }
  arc(x, y, r, width, color, part) {
    const n = 60;
    for (let i = 0; i < n && i / n < part; i++) {
      const a = (TAU * i) / n - Math.PI / 2, b = a + (TAU * 0.72) / n;
      this.line([x + r * Math.cos(a), y + r * Math.sin(a)], [x + r * Math.cos(b), y + r * Math.sin(b)], width, color);
    }
  }
  text(s, x, y, font, fill, align = 'center', alpha = 1) {
    const { g } = this;
    g.globalAlpha = clamp(alpha);
    g.font = font; g.fillStyle = fill; g.textAlign = align; g.textBaseline = 'middle';
    g.fillText(s, x, y);
    g.globalAlpha = 1;
  }
  mono(s, x, y, size, fill, align, alpha) { this.text(s, x, y, `700 ${size}px Mono, monospace`, fill, align, alpha); }
  /** A number in the middle of a vessel. It gets smaller if it has many digits. */
  number(s, x, y, size, fill, alpha) { const n = String(s); this.text(n, x, y + size * 0.03, `${n.length > 3 ? (size * 3) / n.length : size}px Anton, Impact, sans-serif`, fill, 'center', alpha); }
}
