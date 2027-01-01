// Records the batteries of the website for the film: node grid.js SITE_ADDRESS OUTPUT_FOLDER
//   grid.mp4   the large picture without its words, 1080p, 60 frames per second
//   grid.txt   what the actors said in every tenth of a second: megawatts and messages so far
// The page runs on a clock of its own, one frame after the other, so a slow machine films the same.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs');
const [site, out] = process.argv.slice(2), only = +process.env.ONLY || 1;
const FPS = 60, MS = 1000 / FPS;
// When the page is at which chapter, in milliseconds, and how long it takes to get there. The cuts in main.blood are about the same.
const AT = [0, 3100, 6000, 9300, 15000, 19000, 22700], MOVE = [0, 2000, 1400, 1400, 1400, 1400, 1400], END = 29000;

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (e) => { throw e; });
  await page.route('**/fleet.js*', async (r) => {
    const answer = await r.fetch(), code = await answer.text();
    const mine = code.replace('setInterval(step, 40);', '').replaceAll('performance.now()', 'clock')
      .replace('self.onmessage = async ({ data }) => {', 'let clock = 0;\nself.onmessage = async ({ data }) => {\n  if (data.tick) { clock += data.tick; if (h) step(); return; }');
    if (mine.includes('setInterval') || !mine.includes('data.tick')) throw new Error('fleet.js has changed, and this script has to follow');
    await r.fulfill({ response: answer, body: mine });
  });
  await page.addInitScript(() => {
    let now = 0, frames = [], later = [], seed = 7;
    const Real = Worker, workers = [];
    window.Worker = class extends Real { constructor(...a) { super(...a); workers.push(this); } };
    Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    performance.now = () => now;
    window.requestAnimationFrame = (f) => frames.push(f);
    window.setTimeout = (f, ms = 0) => later.push([now + ms, f]);
    window.tick = (ms) => {
      now += ms;
      for (const w of workers) w.postMessage({ tick: ms });
      const due = later.filter((x) => x[0] <= now);
      later = later.filter((x) => x[0] > now);
      for (const x of due) x[1]();
      const all = frames;
      frames = [];
      for (const f of all) f(now);
    };
  });
  await page.goto(site);
  await page.addStyleTag({ content: '.top, .chapter, .meter, .pill, .tag { visibility: hidden !important; } html { scroll-behavior: auto !important; }' });
  await page.waitForTimeout(3000);
  for (let i = 0; i < 90; i++) await page.evaluate((ms) => tick(ms), MS);
  const tops = await page.evaluate(() => [...document.querySelectorAll('.chapter:not(#messages)')].map((c) => { const r = c.getBoundingClientRect(); return Math.max(0, scrollY + r.top + r.height / 2 - innerHeight / 2); }));
  const where = (t) => {
    let i = 0;
    while (i < AT.length - 1 && t >= AT[i + 1] - MOVE[i + 1] / 2) i++;
    const u = i ? Math.min(1, (t - AT[i] + MOVE[i] / 2) / MOVE[i]) : 1;
    return i ? tops[i - 1] + (tops[i] - tops[i - 1]) * u * u * (3 - 2 * u) : tops[0];
  };
  fs.mkdirSync(`${out}/frames`, { recursive: true });
  const said = [];
  for (let n = 0; n < (END / 1000) * FPS; n++) {
    const now = await page.evaluate(([y, ms]) => { scrollTo(0, y); tick(ms); return [document.querySelector('[data-power]').textContent, document.querySelector('[data-got]').textContent]; }, [where(n * MS), MS]);
    if (n % 6 === 0) said.push(`${now[0]} ${now[1].replaceAll(',', '')}`);
    if (n % only === 0) await page.screenshot({ path: `${out}/frames/${String(n).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 95 });
  }
  await browser.close();
  fs.writeFileSync(`${out}/grid.txt`, said.join('\n'));
  if (only === 1) execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', `${FPS}`, '-i', `${out}/frames/%05d.jpg`, '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-preset', 'fast', '-crf', '12', '-g', '30', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', `${out}/grid.mp4`]);
})();
