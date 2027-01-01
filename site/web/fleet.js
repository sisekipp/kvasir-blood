// The power plant runs beside the page, in a worker: all batteries, their regions and the plant are
// actors in kvasir.wasm. The page tells it what happens, and is told ten times a second what the
// regions know.
import { live } from './live.js';

let k, h = 0, n = 0, on = false, last = 0, told = 0, asked = -1;
// How many messages had arrived in each fifth of a second, which is how often a region says so.
let counts = [];
const SECOND = 40, RUSH = 4000;
let rush = null;
const channel = new MessageChannel();
channel.port1.onmessage = () => full();
const got = () => k.live_fleet_got(h) >>> 0;

self.onmessage = async ({ data }) => {
  if (data.open) {
    try {
      k = await live();
      const [regions, each] = data.open;
      n = regions * each;
      h = k.live_fleet_open(regions, each);
      last = performance.now();
      setInterval(step, 40);
      on = true;
    } catch (why) { console.error(why); postMessage({ failed: true }); }
    return;
  }
  if ('ask' in data) { asked = data.ask; if (h) look(performance.now()); return; }
  if (data.rush && h && !rush) { rush = { at: performance.now(), got: got() }; full(); return; }
  if ('run' in data) { on = data.run; last = performance.now(); }
  if (!h) return;
  if (data.tell) for (const i of data.tell) k.live_fleet_tell(h, i, data.what);
  if (data.order) for (const i of data.order) k.live_fleet_order(h, i, data.what);
};

function step() {
  if (rush) return;
  const now = performance.now(), ms = Math.min(120, Math.floor(now - last));
  if (!on || ms <= 0) return;
  last = now;
  k.live_fleet_pass(h, ms);
  const count = got();
  if (count !== counts.at(-1)) counts = [...counts, count].slice(-6);
  if (now - told >= 95) look(now);
}

/** Full speed: no battery waits for its second any more, they report again as soon as all others have. */
function full() {
  const now = performance.now(), until = now + 12;
  do k.live_fleet_pass(h, SECOND); while (performance.now() < until);
  const t = performance.now() - rush.at, rate = ((got() - rush.got) / t) * 1000;
  if (now - told >= 95) look(now, t < RUSH ? rate : undefined);
  if (t < RUSH) { channel.port2.postMessage(0); return; }
  postMessage({ rushed: rate });
  rush = null; counts = []; last = performance.now();
}

/** Tells the page how things are. */
function look(now, fast) {
  told = now;
  const at = k.blood_alloc(4 * n, 16) >>> 0;
  k.live_fleet_seen(h, at, n);
  const seen = new Uint16Array(new Uint32Array(k.memory.buffer, at, n));
  k.blood_free(at, 4 * n);
  let home;
  if (asked >= 0) { const x = Number(BigInt.asUintN(64, k.live_fleet_about(h, asked))); home = { number: asked, charge: x % 65536, got: Math.floor(x / 65536) }; }
  const rate = fast ?? (counts.length === 6 ? counts[5] - counts[0] : 0);
  postMessage({ seen, home, rate, fast: fast !== undefined, heard: k.live_fleet_heard(h), got: got(), kw: k.live_fleet_power(h) }, [seen.buffer]);
}
