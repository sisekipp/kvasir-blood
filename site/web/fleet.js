// The power plant runs beside the page, in a worker: all batteries, their regions and the plant are
// actors in kvasir.wasm. The page tells it what happens, and is told ten times a second what the
// regions know.
import { live } from './live.js';

let k, h = 0, n = 0, on = false, last = 0, told = 0;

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
  if ('run' in data) { on = data.run; last = performance.now(); }
  if (!h) return;
  if (data.tell) for (const i of data.tell) k.live_fleet_tell(h, i, data.what);
  if (data.order) for (const i of data.order) k.live_fleet_order(h, i, data.what);
};

function step() {
  const now = performance.now(), ms = Math.min(120, Math.floor(now - last));
  if (!on || ms <= 0) return;
  last = now;
  k.live_fleet_pass(h, ms);
  if (now - told < 95) return;
  told = now;
  const at = k.blood_alloc(4 * n, 16) >>> 0;
  k.live_fleet_seen(h, at, n);
  const seen = new Uint16Array(new Uint32Array(k.memory.buffer, at, n));
  k.blood_free(at, 4 * n);
  postMessage({ seen, heard: k.live_fleet_heard(h), got: k.live_fleet_got(h) >>> 0, kw: k.live_fleet_power(h) }, [seen.buffer]);
}
