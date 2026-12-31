// The start page: the large picture, headlines that land, and the scenes.
import { calm } from './stage.js';
import { start } from './scenes.js';
import { grid } from './grid.js';

const waiting = document.querySelectorAll('.scene h2, .fast h2, .listing, .three');
if (!calm.matches && 'IntersectionObserver' in window) {
  const o = new IntersectionObserver((all) => { for (const e of all) if (e.isIntersecting) { e.target.classList.remove('wait'); o.unobserve(e.target); } }, { threshold: 0.35 });
  for (const el of waiting) { el.classList.add('wait'); o.observe(el); }
}

const page = document.documentElement.classList;
grid(document.querySelector('.story')).then(() => {
  page.add('sky-on');
  // The drops are the face now, so the drawing keeps only its letters.
  const logo = document.querySelector('.logo'), all = [...logo.querySelectorAll('.letter')].map((l) => l.getBBox());
  const x = Math.min(...all.map((b) => b.x)), y = Math.min(...all.map((b) => b.y));
  logo.setAttribute('viewBox', [x, y, Math.max(...all.map((b) => b.x + b.width)) - x, Math.max(...all.map((b) => b.y + b.height)) - y].join(' '));
}).catch((why) => { console.warn(why); page.add('no-sky'); });
start();
