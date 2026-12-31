// The start page: the face that drops become, headlines that land, and the scenes.
import { Stage, chance, ink, calm } from './stage.js';
import { start } from './scenes.js';

const waiting = document.querySelectorAll('main h2, .listing, .three');
if (!calm.matches && 'IntersectionObserver' in window) {
  const o = new IntersectionObserver((all) => { for (const e of all) if (e.isIntersecting) { e.target.classList.remove('wait'); o.unobserve(e.target); } }, { threshold: 0.35 });
  for (const el of waiting) { el.classList.add('wait'); o.observe(el); }
}

hero();
start();

function hero() {
  const rain = document.querySelector('.rain'), logo = document.querySelector('.logo'), g = rain.getContext('2d');
  // Only the shapes of a stage, on a canvas as large as the hero.
  const pen = Object.assign(Object.create(Stage.prototype), { g });
  let drops = [], running = false, seen = true;
  const fit = () => {
    const d = Math.min(devicePixelRatio || 1, 2);
    rain.width = rain.clientWidth * d; rain.height = rain.clientHeight * d;
    g.setTransform(d, 0, 0, d, 0, 0);
  };
  new ResizeObserver(fit).observe(rain); fit();
  /** A point of the logo on the canvas. */
  const at = (x, y) => { const a = logo.getBoundingClientRect(), b = rain.getBoundingClientRect(), k = a.width / 780; return [a.left - b.left + (x - 50) * k, a.top - b.top + (y - 20) * k, k]; };
  const loop = (draw) => { const t0 = performance.now(); const f = (now) => { g.clearRect(0, 0, rain.clientWidth, rain.clientHeight); if (draw(now - t0) !== false) requestAnimationFrame(f); }; requestAnimationFrame(f); };

  function fall() {
    if (running) return;
    running = true;
    let last = performance.now();
    const f = (now) => {
      const dt = Math.min(Math.max(now - last, 0), 50) / 1000; last = now;
      g.clearRect(0, 0, rain.clientWidth, rain.clientHeight);
      for (const d of drops) { d.v += 1500 * dt; d.y += d.v * dt; d.x += d.vx * dt; pen.drop(d.x, d.y, d.h, Math.atan2(-d.vx, d.v), ink.red); }
      drops = drops.filter((d) => d.y < rain.clientHeight + 40);
      running = drops.length > 0;
      if (running) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }
  function bleed(n) {
    for (let i = 0; i < n; i++) {
      const [x, y, k] = at(n === 1 ? 150 : 95 + 110 * Math.random(), n === 1 ? 320 : 285 + 25 * Math.random());
      drops.push({ x, y, v: n === 1 ? 0 : -120 * Math.random(), vx: n === 1 ? 0 : 180 * (Math.random() - 0.5), h: (n === 1 ? 26 : 14 + 16 * Math.random()) * Math.max(k, 0.7) });
    }
    fall();
  }
  logo.querySelector('.mask').addEventListener('click', () => bleed(7));
  if (calm.matches) return;

  logo.classList.add('wait');
  loop((t) => {
    if (t > 520) { logo.classList.remove('wait'); return false; }
    const [cx, cy, k] = at(150, 185);
    for (let i = 0; i < 26; i++) {
      const u = Math.min(1, Math.max(0, (t - 9 * i) / (480 - 9 * i)));
      const th = (Math.PI * 2 * (i + 0.6 * chance(i, 3))) / 26, far = 520 * k * (1 - u * u);
      pen.drop(cx + far * Math.cos(th), cy + far * 0.8 * Math.sin(th), (16 + 22 * chance(i, 8)) * k * Math.min(1, u * 5), th + Math.PI / 2, ink.red);
    }
    pen.disc(cx, cy, 78 * k * Math.min(1, Math.max(0, (t - 240) / 260)), 5, ink.red);
  });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(rain);
  setInterval(() => { if (seen && !document.hidden) bleed(1); }, 4200);
}
