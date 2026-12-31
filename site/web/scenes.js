// The scenes. Every number in them except in `memory` and `cluster` comes from actors that run in
// kvasir.wasm: this file only decides when a drop has arrived, and then gives the actor its turn.
import { Stage, ink, mix, ease, calm } from './stage.js';
import { live, orders } from './live.js';

const $ = (root, name) => root.querySelector(`[data-${name}]`);
/** Text that only changes when it is different, so that a screen reader says it once. */
const say = (el, html) => { if (el && el.dataset.now !== html) { el.dataset.now = html; el.innerHTML = html; } };

// ── Two at the same time, without and with an actor ──────────────────────────

const SIZE = { wide: [560, 340] };
const WHO = [{ name: 'Anna', x: 64 }, { name: 'Ben', x: 496 }];

/** Two people who want a seat, and under them what they have got. */
function people(s, got, busy) {
  WHO.forEach((p, i) => {
    s.disc(p.x, 150, 52, 2 + i, busy(i) ? ink.white : ink.paper);
    s.mono(p.name, p.x, 150, 19, ink.ground);
    if (got[i] === 'ticket') s.ticket(p.x, 246, 1 + 0.25 * s.thump(`got${i}`), 'SEAT 1');
    else if (got[i]) s.mono(got[i], p.x, 246, 18, ink.grey);
  });
}
const sold = (got) => got.filter((x) => x === 'ticket').length;
const told = (got, start) => {
  const n = sold(got), no = WHO.filter((_, i) => got[i] === 'sold out').map((p) => p.name).join(' and ');
  if (n === 2) return '<strong>2 tickets for 1 seat.</strong>';
  if (n === 1) return `1 ticket for 1 seat.${no ? ` ${no} knows that it is sold out.` : ''}`;
  return start;
};

/** An ordinary number in memory. Both read it, and write back one less. */
function memory(root) {
  let free = 1;
  const does = [null, null], got = [null, null];
  const tell = () => say($(root, 'says'), told(got, 'Both look, take a ticket, and write down what is left.'));
  const s = new Stage($(root, 'stage'), {
    draw(s) {
      people(s, got, (i) => does[i]);
      s.square(280, 150, 78 * (1 + 0.05 * s.thump('write')), ink.faint);
      s.number(free, 280, 140, 74, ink.white);
      s.mono('free', 280, 200, 17, ink.grey);
      does.forEach((d, i) => { if (d) s.mono(d, i ? 418 : 142, 84, 18, ink.paper); });
    },
  }, SIZE);
  function go(i) {
    const out = i ? [444, 150] : [116, 150], by = i ? [372, 150] : [188, 150];
    const read = free;
    does[i] = `reads ${read}`;
    s.fly(by, out, 480, { ink: ink.grey, ease: ease.out });
    s.after(900, () => {
      if (read === 0) { does[i] = null; got[i] = 'sold out'; tell(); return; }
      does[i] = `writes ${read - 1}`;
      s.fly(out, by, 420, { ease: ease.in, done() {
        free = read - 1; got[i] = 'ticket';
        s.hit('write'); s.hit(`got${i}`); tell();
        s.after(350, () => { does[i] = null; });
      } });
    });
  }
  tell();
  return {
    buy(i) { if (!does[i] && !got[i]) go(i); },
    reset() { s.clear(); free = 1; does.fill(null); got.fill(null); tell(); s.paint(); },
  };
}

/** The same with an actor that decides who gets the seat. */
function office(root, k) {
  let h = k.live_office_open(1, 100), busy = false, line = [];
  const got = [null, null], asked = [false, false];
  const tell = () => say($(root, 'says'), told(got, 'Both send a message. The office answers.'));
  const s = new Stage($(root, 'stage'), {
    draw(s) {
      people(s, got, () => false);
      s.disc(280, 150, 86 * (1 + 0.07 * s.thump('turn')), 1, ink.red);
      s.number(k.live_office_look(h, 0), 280, 140, 78, ink.white);
      s.mono('free', 280, 200, 17, ink.white);
      // What waits stands in one line under the office, the oldest first.
      line.forEach((who, n) => s.drop(280 + 44 * (n - (line.length - 1) / 2), 284, 38, Math.PI, ink.paper));
      if (line.length) s.mono(line.length === 1 ? 'waits' : 'wait, one after the other', 280, 324, 17, ink.grey);
    },
  }, SIZE);
  function work() {
    if (busy || line.length === 0) return;
    busy = true;
    s.after(420, () => {
      const who = line.shift();
      s.fly([280, 272], [280, 212], 160, { ease: ease.in, size: 38, done() {
        const answer = k.live_office_turn(h);
        s.hit('turn');
        s.fly(who ? [372, 150] : [188, 150], who ? [444, 150] : [116, 150], 380, { ink: answer === 1 ? ink.red : ink.grey, done() { got[who] = answer === 1 ? 'ticket' : 'sold out'; s.hit(`got${who}`); tell(); } });
        busy = false; work();
      } });
    });
  }
  tell();
  return {
    buy(i) {
      if (asked[i]) return;
      asked[i] = true;
      s.fly(i ? [444, 150] : [116, 150], i ? [322, 256] : [238, 256], 520, { says: 'Buy(1)', done() { if (k.live_office_buy(h, 1)) { line.push(i); s.paint(); work(); } } });
    },
    reset() { s.clear(); k.live_office_close(h); h = k.live_office_open(1, 100); line = []; busy = false; got.fill(null); asked.fill(false); tell(); s.paint(); },
  };
}

function race(root, k) {
  const both = [memory($(root, 'without')), office($(root, 'with'), k)];
  const wants = [false, false];
  const buy = (i) => { wants[i] = true; both.forEach((x) => x.buy(i)); };
  const reset = () => { wants.fill(false); both.forEach((x) => x.reset()); };
  // Who has a ticket or a no wants the last seat of the next concert.
  const again = (i) => { if (wants[i]) reset(); buy(i); };
  root.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => again(Number(b.dataset.buy))));
  $(root, 'both').addEventListener('click', () => { if (wants[0] || wants[1]) reset(); buy(0); buy(1); });
  $(root, 'reset').addEventListener('click', reset);
  once(root, () => { if (wants[0] || wants[1]) return; buy(0); buy(1); });
}

/** Plays something the first time it is in view, unless the visitor wants less motion. */
function once(el, play) {
  if (calm.matches) return;
  const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); setTimeout(play, 450); } }, { threshold: 0.55 });
  o.observe(el);
}

// ── A failure ────────────────────────────────────────────────────────────────

function fails(root, k) {
  const X = 280, Y = 288, R = 92;
  const h = k.live_office_open(70, 3), look = (n) => k.live_office_look(h, n);
  let mail = [], busy = false, broke = 0, missing = 0;
  const idle = 'There is paper for 3 tickets. Ask for 4, and look at what waits.';
  const s = new Stage($(root, 'stage'), {
    begin(play) { say($(root, 'says'), idle); if (play) { buy(4); s.after(250, () => buy(1)); s.after(500, () => buy(1)); } },
    draw(s) {
      mail.forEach((m, i) => {
        const y = Y - R - 34 - 50 * i;
        s.drop(X, y, 36, 0, ink.paper);
        s.mono(m, X + 28, y, 19, ink.paper, 'left');
      });
      if (missing) {
        const gone = s.t - broke, out = ease.out(Math.min(1, gone / 420)) * (1 - ease.both(Math.max(0, Math.min(1, (gone - 1160) / 340))));
        s.shards(X, Y, R, out, out > 0.5 ? ink.wine : ink.red);
        s.mono(`NoPaper { missing: ${missing} }`, X, Y, 19, ink.white, 'center', gone < 1160 ? gone / 200 : 0);
        return;
      }
      s.disc(X, Y, R * (1 + 0.07 * s.thump('turn')), 1, ink.red);
      s.number(look(0), X, Y - 8, 80, ink.white);
      s.mono('seats free', X, Y + 54, 16, ink.white);
      s.mono(`paper for ${look(1)}`, X + R + 22, Y, 18, ink.grey, 'left');
    },
  }, { wide: [560, 420] });
  function buy(n) {
    if (!k.live_office_buy(h, n)) { say($(root, 'says'), 'The mailbox is full, so the message came back.'); return; }
    mail.push(`Buy(${n})`);
    s.paint();
    work();
  }
  function work() {
    if (busy || mail.length === 0) return;
    busy = true;
    s.after(850, () => {
      mail.shift();
      k.live_office_turn(h);
      missing = look(3);
      if (!missing) {
        s.hit('turn'); busy = false;
        if (!mail.length) say($(root, 'says'), `All messages are handled. ${look(0)} seats are free, and there is paper for ${look(1)}.`);
        work();
        return;
      }
      broke = s.t;
      say($(root, 'says'), `Not enough paper, so it fails. ${mail.length ? `${mail.length} ${mail.length === 1 ? 'message waits' : 'messages wait'}.` : ''}`);
      s.after(1500, () => {
        k.live_office_wake(h);
        missing = 0; busy = false;
        s.hit('turn');
        say($(root, 'says'), `It has started again with a new roll of paper, and still knows its ${look(0)} free seats.`);
        work();
      });
    });
  }
  root.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => buy(Number(b.dataset.buy))));
}

// ── A full mailbox ───────────────────────────────────────────────────────────

function full(root, k) {
  const Y = 200, h = k.live_office_open(100_000, 100_000);
  let coming = 0, back = false, working = false;
  const s = new Stage($(root, 'stage'), {
    begin(play) { say($(root, 'says'), 'Three messages fit into this mailbox.'); if (play) for (let i = 0; i < 4; i++) s.after(700 * i, send); },
    draw(s) {
      const has = k.live_office_look(h, 2);
      s.disc(70, Y, 56 * (1 + 0.08 * s.thump('home')), 2, ink.paper);
      s.mono('fan', 70, Y, 19, ink.ground);
      s.disc(472, Y, 80 * (1 + 0.05 * s.thump('turn')), 1, working ? ink.red : ink.wine);
      s.number(working ? 'WORKS' : 'BUSY', 472, Y, working ? 74 : 52, ink.white);
      for (let i = 0; i < 3; i++) {
        const x = 372 - 46 * i - 6 * s.thump('bounce');
        if (i < has) s.drop(x, Y, 42, -Math.PI / 2, ink.red);
        else s.disc(x, Y, 5, i, ink.faint);
      }
      s.mono(`mailbox ${has} of 3`, 326, Y - 62, 18, has === 3 ? ink.paper : ink.grey);
      if (back) s.mono('.Err(.Full { msg })', 20, Y + 92, 19, ink.paper, 'left');
    },
  }, { wide: [560, 340] });
  function send() {
    if (coming > 4) return;
    coming++; back = false;
    s.fly([132, Y], [236, Y], 460, { ease: ease.in, done() {
      coming--;
      if (k.live_office_buy(h, 1)) { say($(root, 'says'), `Accepted. ${k.live_office_look(h, 2)} of 3 wait.`); return; }
      s.hit('bounce');
      s.fly([236, Y], [132, Y], 460, { ease: ease.out, done() { back = true; s.hit('home'); say($(root, 'says'), 'No room. The fan has the message back and can decide what to do.'); } });
    } });
  }
  function work() {
    if (working) return;
    working = true;
    const next = () => {
      if (!k.live_office_turn(h)) { working = false; s.paint(); say($(root, 'says'), 'The mailbox is empty, and there is room again.'); return; }
      s.hit('turn');
      s.after(500, next);
    };
    s.after(200, next);
  }
  $(root, 'send').addEventListener('click', send);
  $(root, 'work').addEventListener('click', work);
}

// ── Questions ────────────────────────────────────────────────────────────────

function asks(root, k) {
  const desk = [72, 210], at = [0, 1, 2].map((i) => [340, 78 + 132 * i]);
  const mute = [...root.querySelectorAll('[data-mute]')];
  let h = 0, begun = 0, round = 0;
  const LIMIT = 2600;
  const told = (i) => (h ? k.live_desk_told(h, i) : 0);
  const toward = (a, b, u) => [mix(a[0], b[0], u), mix(a[1], b[1], u)];
  const s = new Stage($(root, 'stage'), {
    begin(play) { if (play) ask(); else say($(root, 'says'), 'Three ticket shops. Decide who stays silent, then ask.'); },
    pass: () => h && s.t - begun < LIMIT,
    draw(s) {
      at.forEach((p, i) => {
        const silent = mute[i].getAttribute('aria-pressed') === 'true', t = told(i);
        // The time that is left is the length of the line.
        if (h && t === 0) s.line(p, toward(p, desk, Math.max(0, 1 - (s.t - begun) / LIMIT)), 3, ink.faint);
        s.disc(...p, 40 * (1 + 0.1 * s.thump(i)), 4 + i, silent ? ink.faint : ink.red);
        if (t === 0) return;
        s.mono(t === 1 ? '.Unanswered' : '.Answered', p[0] + 56, p[1] - 13, 19, ink.paper, 'left');
        s.mono(t === 1 ? 'after 100 ms' : `price ${t}`, p[0] + 56, p[1] + 13, 19, ink.grey, 'left');
      });
      s.disc(...desk, 62 * (1 + 0.06 * s.thump('desk')), 2, ink.paper);
      s.mono('asks', ...desk, 19, ink.ground);
    },
  }, { wide: [560, 420] });
  function ask() {
    s.clear();
    if (h) k.live_desk_close(h);
    const mine = ++round;
    h = k.live_desk_open(mute.reduce((m, b, i) => m | (b.getAttribute('aria-pressed') === 'true' ? 1 << i : 0), 0));
    begun = s.t;
    say($(root, 'says'), 'The questions are on their way. The one who asks does not stand still.');
    at.forEach((p, i) => {
      const out = toward(desk, p, 0.28), by = toward(desk, p, 0.82);
      s.after(90 * i, () => s.fly(out, by, 560, { size: 34, done() {
        k.live_desk_turn(h, i);
        s.hit(i);
        if (mute[i].dataset.asked === 'true') return;
        s.after(180 + 260 * i, () => s.fly(by, out, 560, { size: 34, ink: ink.red, done() { k.live_desk_turn(h, 3); s.hit('desk'); } }));
      } }));
      mute[i].dataset.asked = mute[i].getAttribute('aria-pressed');
    });
    s.after(LIMIT, () => {
      if (mine !== round) return;
      k.live_desk_late(h);
      const all = [0, 1, 2].map(told), good = all.filter((t) => t > 1);
      if (good.length < 3) s.hit('desk');
      say($(root, 'says'), `${good.length} answered, ${3 - good.length} did not. ${good.length ? `The best price is ${Math.min(...good)}.` : 'And the fan knows that, too.'}`);
    });
  }
  mute.forEach((b) => b.addEventListener('click', () => { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); ask(); }));
  $(root, 'ask').addEventListener('click', ask);
}

// ── Timers ───────────────────────────────────────────────────────────────────

function timer(root, k) {
  let h = k.live_seat_open(), left = 0, rest = 0, fresh = false;
  const X = 330, Y = 190, hold = $(root, 'hold'), pay = $(root, 'pay');
  const is = () => k.live_seat_is(h);
  const buttons = () => { hold.disabled = is() === 1; pay.disabled = is() !== 1; hold.textContent = is() === 2 ? 'Hold another seat' : 'Hold the seat'; };
  const s = new Stage($(root, 'stage'), {
    begin(play) { if (play) take(); else if (!fresh) say($(root, 'says'), 'Hold it, and then pay in time, or do not.'); },
    pass(dt) {
      if (is() !== 1) return false;
      const ms = Math.floor(dt + rest);
      rest += dt - ms;
      left = Math.max(1, left - ms);
      k.live_seat_pass(h, ms);
      if (is() === 0) { s.hit('ring'); buttons(); say($(root, 'says'), 'Nobody has paid in time. The seat is free again.'); }
      return true;
    },
    draw(s) {
      const now = is();
      if (now === 1) s.arc(X, Y, 128, 8, ink.paper, left / 5000);
      s.disc(X, Y, 96 * (1 + 0.07 * s.thump('said') + 0.12 * s.thump('ring')), 1, now === 0 ? ink.wine : ink.red);
      s.number(now === 1 ? Math.ceil(left / 1000) : now === 2 ? 'SOLD' : 'FREE', X, Y, now === 1 ? 88 : 80, ink.white);
    },
  }, { wide: [560, 380] });
  function take() {
    if (is() === 1) return;
    fresh = true;
    if (is() === 2) { k.live_seat_close(h); h = k.live_seat_open(); s.paint(); }
    s.fly([40, Y], [200, Y], 260, { ease: ease.in, says: 'Hold', done() {
      if (is() !== 0) return;
      k.live_seat_hold(h); left = 5000; rest = 0; s.hit('said'); buttons(); s.wake();
      say($(root, 'says'), 'It is held for you. Pay before its timer rings.');
    } });
  }
  hold.addEventListener('click', take);
  pay.addEventListener('click', () => s.fly([40, Y], [200, Y], 260, { ease: ease.in, says: 'Pay', done() {
    if (is() !== 1) return;
    k.live_seat_pay(h); s.hit('said'); buttons();
    say($(root, 'says'), 'Paid in time. The timer is cancelled, and the seat is yours.');
  } }));
  buttons();
}

// ── Streams ──────────────────────────────────────────────────────────────────

function stream(root, k) {
  const pace = $(root, 'pace'), pause = $(root, 'pause');
  const every = () => Math.round(1000 / Number(pace.value));
  const h = k.live_flow_open(every());
  /** Where each element is drawn, which follows where it is. */
  const spot = new Map();
  let run = false, rest = 0;
  const names = ['scans', 'counts', 'lets in'];
  const s = new Stage($(root, 'stage'), {
    begin(play) { set(play); },
    pass(dt) {
      if (!run) return false;
      rest += dt;
      const ms = Math.floor(rest);
      rest -= ms;
      k.live_flow_pass(h, ms);
      const [a, b, c] = [0, 1, 2].map((i) => k.live_flow_count(h, i));
      // In front of the second and the third actor stands what waits for them, the oldest first.
      for (let n = c; n < a; n++) {
        const leg = n < b ? 1 : 0, ahead = leg ? n - c : n - b;
        const to = leg + Math.max(0.27, 0.73 - 0.115 * ahead);
        const now = spot.get(n) ?? 0.2;
        spot.set(n, now + Math.min(to - now, dt * 0.0016));
      }
      for (const n of spot.keys()) {
        if (n >= c) continue;
        const now = spot.get(n) + dt * 0.0016;
        if (now > 1.85) { spot.delete(n); s.hit(2); } else spot.set(n, now);
      }
      return true;
    },
    draw(s) {
      const place = (u) => (s.narrow ? [170, 90 + 230 * u] : [130 + 350 * u, 130]);
      const turn = s.narrow ? 0 : -Math.PI / 2;
      for (const u of spot.values()) if (u < 0.86 || u > 1.14) s.drop(...place(u), 38, turn, ink.paper);
      const counts = [0, 1, 2].map((i) => k.live_flow_count(h, i));
      names.forEach((name, i) => {
        const [x, y] = place(i), slow = i === 2 && Number(pace.value) < 4;
        s.disc(x, y, 72 * (1 + (i === 2 ? 0.08 * s.thump(2) : 0)), 1 + i, slow ? ink.wine : ink.red);
        s.mono(name, x, y, 19, ink.white);
        if (s.narrow) s.mono(String(counts[i]), x + 96, y, 24, ink.grey, 'left');
        else s.mono(String(counts[i]), x, y + 104, 24, ink.grey);
      });
    },
  }, { wide: [960, 260], narrow: [440, 640] });
  function set(on) { run = on; pause.textContent = on ? 'Pause' : 'Let it flow'; s.wake(); }
  const words = () => { const n = Number(pace.value); $(root, 'much').textContent = `${n} per second`; say($(root, 'says'), n < 8 ? `The door lets in ${n} per second, so the first one scans ${n} per second. Nobody told it to; the stream did.` : 'All three keep up. Now slow down the door.'); };
  pace.addEventListener('input', () => { k.live_flow_pace(h, every()); words(); });
  pause.addEventListener('click', () => set(!run));
  words();
}

// ── Every order ──────────────────────────────────────────────────────────────

/** Puts the situations into columns by the number of steps, and keeps lines short. */
function lay(a) {
  const deep = Math.max(...a.spots.map((x) => x[0]));
  const cols = Array.from({ length: deep + 1 }, () => []);
  a.spots.forEach(([d], i) => cols[d].push(i));
  const near = a.spots.map(() => [[], []]);
  for (const [x, y] of a.steps) { near[x][1].push(y); near[y][0].push(x); }
  const at = a.spots.map(() => 0);
  const spread = (c) => c.forEach((i, n) => { at[i] = (n + 0.5) / c.length - 0.5; });
  cols.forEach(spread);
  for (let round = 0; round < 12; round++) {
    const side = round % 2, order = side ? [...cols].reverse() : cols;
    for (const c of order) {
      const pull = new Map(c.map((i) => { const all = near[i][side]; return [i, all.length ? all.reduce((sum, j) => sum + at[j], 0) / all.length : at[i]]; }));
      c.sort((x, y) => pull.get(x) - pull.get(y));
      spread(c);
    }
  }
  // The ends are larger than the rest and need more room.
  const last = cols[deep];
  last.forEach((i, n) => { at[i] = 0.3 * (n - (last.length - 1) / 2); });
  const most = Math.max(...cols.map((c) => c.length));
  return { deep, at: a.spots.map(([d, , end], i) => [d / deep, d === deep ? at[i] : end >= 0 ? 0.24 : at[i] * Math.min(1, (cols[d].length + 0.6) / most)]) };
}

/** `actor 1, Person.Hall { free: 1, sold: 0 }, handles Ask.Look { 0: actor 2 }` in fewer words. */
function plain(line) {
  const name = { 1: 'The hall', 2: 'Anna', 3: 'Ben', 4: 'Cleo' };
  const [, who, what] = line.match(/^actor (\d), .*, handles (.*)$/) ?? [];
  if (!who) return line;
  const n = what.match(/0: (?:actor )?(\d+)/)?.[1], free = line.match(/free: (\d+)/)?.[1];
  if (what === 'Started') return who === '1' ? 'The hall opens with one seat' : `${name[who]} comes and asks what is free`;
  if (what.startsWith('Ask.Look')) return `The hall tells ${name[n]}: ${free} free`;
  if (what.startsWith('Ask.Free')) return n === '0' ? `${name[who]} goes home` : `${name[who]} reads ${n} and takes the seat`;
  if (what.startsWith('Ask.Take')) return `The hall hands out ticket number ${Number(line.match(/sold: (\d+)/)?.[1]) + 1}`;
  return line;
}

function every(root, k) {
  const course = $(root, 'course'), choice = [...root.querySelectorAll('[data-careful]')], many = [...root.querySelectorAll('[data-many]')];
  let a, map, from = 0, lit = -1;
  const STEP = 130;
  const s = new Stage($(root, 'stage'), {
    begin() { play(); },
    pass: () => a && s.t - from < STEP * (map.deep + a.way.length + 4),
    draw(s) {
      if (!a) return;
      const gone = calm.matches ? 1e9 : s.t - from, big = a.spots.length > 100;
      const put = (i) => { const [u, v] = map.at[i]; return s.narrow ? [220 + v * 400, 34 + u * 500] : [40 + u * 860, 180 + v * 320]; };
      const end = STEP * (map.deep + 1), found = gone > end && !a.proved, right = gone > end && a.proved;
      for (const [x, y] of a.steps) {
        const u = Math.min(1, (gone - STEP * a.spots[x][0]) / STEP);
        if (u <= 0) continue;
        const p = put(x), q = put(y);
        s.line(p, [mix(p[0], q[0], u), mix(p[1], q[1], u)], right ? 4 : big ? 1 : 2, right ? ink.red : found || big ? ink.faint : ink.grey);
      }
      // The shortest way to the mistake.
      const way = found ? Math.min(a.way.length, 1 + Math.floor((gone - end) / STEP)) : 0;
      for (let n = 1; n < way; n++) s.line(put(a.way[n - 1]), put(a.way[n]), 6, ink.red);
      a.spots.forEach(([d, , last], i) => {
        if (gone < STEP * d) return;
        const [x, y] = put(i), n = a.way.indexOf(i), on = right || (n >= 0 && n < way);
        if (last < 0) { s.disc(x, y, (big ? 4 : 7.5) + (on ? 3 : 0) + (n === lit && n > 0 ? 6 : 0), i, on ? ink.red : found ? ink.faint : ink.paper); return; }
        s.disc(x, y, big ? 24 : 32, 35, on ? ink.red : found ? ink.grey : ink.paper);
        s.number(last, x, y, big ? 21 : 29, on ? ink.white : ink.ground);
      });
    },
  }, { wide: [960, 360], narrow: [440, 568] });
  function play() {
    const careful = choice.find((b) => b.getAttribute('aria-pressed') === 'true').dataset.careful === '1';
    const n = Number(many.find((b) => b.getAttribute('aria-pressed') === 'true').dataset.many);
    const began = performance.now();
    a = orders(k, n, careful);
    const took = Math.max(1, Math.round(performance.now() - began));
    map = lay(a); from = s.t; lit = -1;
    const ends = a.spots.filter((x) => x[2] >= 0), all = ends.reduce((sum, x) => sum + x[1], 0), lost = ends.filter((x) => x[2] !== 1).reduce((sum, x) => sum + x[1], 0);
    const num = (x) => x.toLocaleString('en-US');
    say($(root, 'says'), a.proved
      ? `<strong>Proved.</strong> All ${num(all)} orders sell the seat once. Your browser has just played ${a.situations} situations in ${took} ms.`
      : `<strong>${num(lost)} of ${num(all)} orders sell the seat twice${n > 2 ? ' or more' : ''}.</strong> Your browser has just played ${a.situations} situations in ${took} ms.`);
    course.hidden = a.proved;
    course.replaceChildren(...a.course.map((line, i) => {
      const li = document.createElement('li');
      li.textContent = plain(line);
      li.title = line;
      li.addEventListener('pointerenter', () => { lit = i + 1; s.paint(); });
      li.addEventListener('pointerleave', () => { lit = -1; s.paint(); });
      return li;
    }));
    s.wake(); s.paint();
  }
  for (const group of [choice, many]) for (const b of group) b.addEventListener('click', () => { group.forEach((x) => x.setAttribute('aria-pressed', x === b)); play(); });
}

// ── State that survives ──────────────────────────────────────────────────────

function booked(root, k) {
  let h = k.live_booked_open(), dark = false, busy = false, sent = 0;
  const X = 280, me = [70, 110], till = [X, 110], disk = [X, 330], plug = $(root, 'kill');
  const look = (n) => k.live_booked_look(h, n);
  const s = new Stage($(root, 'stage'), {
    begin(play) { say($(root, 'says'), 'Buy a ticket, and pull the plug whenever you like.'); if (play) { buy(); s.after(2600, buy); s.after(3700, kill); } },
    draw(s) {
      s.disc(...me, 52 * (1 + 0.08 * s.thump('me')), 3, ink.paper);
      s.mono('Ben', ...me, 19, ink.ground);
      s.mono(look(2) === 1 ? '1 ticket' : `${look(2)} tickets`, me[0] - 52, me[1] + 82, 18, ink.grey, 'left');
      if (dark) { s.disc(...till, 78, 1, ink.faint, 0.45); s.number('OFF', ...till, 48, ink.grey); }
      else { s.disc(...till, 78 * (1 + 0.07 * s.thump('till')), 1, ink.red); s.number(look(0), ...till, 72, ink.white); }
      s.square(...disk, 52 * (1 + 0.06 * s.thump('disk')), ink.faint);
      s.number(look(1), ...disk, 50, ink.white);
      s.mono('the program', X + 96, till[1], 18, ink.grey, 'left');
      s.mono('the disk', X + 96, disk[1], 18, ink.grey, 'left');
    },
  }, { wide: [560, 410] });
  function buy() {
    if (dark || sent >= 4) return;
    sent++;
    s.fly([132, 110], [194, 110], 320, { ease: ease.in, size: 36, says: 'Buy', done() { sent--; if (!dark && k.live_booked_sell(h)) work(); } });
  }
  /** One turn after the other, with a drop between the actor and the disk. */
  function work() {
    if (busy || dark) return;
    const before = look(2), who = k.live_booked_step(h);
    if (who === 0) return;
    busy = true;
    const go = () => { busy = false; work(); };
    if (who === 1) { s.hit('disk'); s.fly([X + 22, 268], [X + 22, 196], 420, { size: 32, ink: ink.grey, done: go }); return; }
    s.hit('till');
    if (look(2) > before) {
      s.fly([194, 110], [132, 110], 380, { size: 36, ink: ink.red, done() { s.hit('me'); } });
      say($(root, 'says'), `It is on the disk, so Ben gets ticket number ${look(2)}.`);
    }
    s.fly([X - 22, 196], [X - 22, 268], 520, { size: 32, ink: look(0) > look(1) ? ink.red : '#0000', done: go });
  }
  function kill() {
    if (dark) return;
    const had = look(0), safe = look(1);
    s.clear(); dark = true; busy = false; sent = 0;
    h = k.live_booked_kill(h);
    say($(root, 'says'), had > safe ? 'Off, in the middle of a sale that was not on the disk yet.' : 'Off.');
    plug.disabled = true; s.paint();
    s.after(1500, () => {
      dark = false; plug.disabled = false; s.hit('till');
      say($(root, 'says'), `Started again, with ${look(0)} sold. ${had > safe ? `The last sale is not there, but Ben never got a ticket for it.` : 'Everything that was confirmed is there.'}`);
    });
  }
  $(root, 'sell').addEventListener('click', buy);
  plug.addEventListener('click', kill);
}

// ── A cluster ────────────────────────────────────────────────────────────────

/** A drawing of what the guide describes. The real thing needs several programs and a network. */
function cluster(root) {
  const names = Array.from({ length: 12 }, (_, i) => 4711 + i);
  const nodes = [0, 1, 2].map((i) => ({ up: true, i }));
  const buttons = [...root.querySelectorAll('[data-node]')];
  const home = new Map(names.map((n, i) => [n, i % 3])), spot = new Map();
  let away = 0;
  const middle = (i) => (s.narrow ? [220, 116 + 256 * i] : [160 + 320 * i, 170]);
  const seat = (n) => {
    const i = home.get(n), mine = names.filter((x) => home.get(x) === i), k = mine.indexOf(n), [x, y] = middle(i);
    const across = mine.length > 6 ? 4 : mine.length > 4 ? 3 : 2, rows = Math.ceil(mine.length / across), gap = mine.length > 6 ? 46 : 58;
    return [x + gap * ((k % across) - (across - 1) / 2), y + gap * (Math.floor(k / across) - (rows - 1) / 2)];
  };
  const s = new Stage($(root, 'stage'), {
    begin(play) { say($(root, 'says'), 'Twelve concerts in three programs. Kill one of them.'); if (play) s.after(1400, () => flip(2)); },
    pass(dt) {
      let moves = false;
      for (const n of names) {
        const to = seat(n), at = spot.get(n) ?? to, u = Math.min(1, dt * 0.007);
        spot.set(n, [mix(at[0], to[0], u), mix(at[1], to[1], u)]);
        if (Math.hypot(at[0] - to[0], at[1] - to[1]) > 0.5) moves = true;
      }
      return moves || away > s.t;
    },
    draw(s) {
      nodes.forEach(({ up, i }) => {
        const [x, y] = middle(i);
        s.disc(x, y, 108 * (1 + 0.05 * s.thump(i)), 7 + i, up ? ink.wine : ink.faint, up ? 1 : 0.35);
        s.mono(up ? `program ${i + 1}` : `program ${i + 1} is gone`, x, y + 128, 18, up ? ink.paper : ink.grey);
      });
      for (const n of names) {
        const [x, y] = spot.get(n) ?? seat(n), up = nodes[home.get(n)].up;
        s.disc(x, y, 24, n, up ? ink.red : ink.faint);
        s.mono(String(n), x, y, 13, up ? ink.white : ink.grey);
      }
    },
  }, { wide: [960, 330], narrow: [440, 770] });
  function share() {
    const up = nodes.filter((x) => x.up).map((x) => x.i);
    if (!up.length) return;
    // As few as possible move: whoever has too many gives some away.
    const most = Math.ceil(names.length / up.length), has = new Map(up.map((i) => [i, 0])), free = [];
    for (const n of names) { const i = home.get(n); if (has.has(i) && has.get(i) < most) has.set(i, has.get(i) + 1); else free.push(n); }
    for (const n of free) { const to = up.reduce((x, y) => (has.get(y) < has.get(x) ? y : x)); home.set(n, to); has.set(to, has.get(to) + 1); }
  }
  function flip(i) {
    const node = nodes[i], up = nodes.filter((x) => x.up).length;
    if (node.up && up < 3) { say($(root, 'says'), 'With three programs one can fail. Start the other one again first.'); return; }
    node.up = !node.up;
    buttons[i].textContent = node.up ? `Kill program ${i + 1}` : `Start program ${i + 1}`;
    s.hit(i);
    if (node.up) { share(); say($(root, 'says'), 'It has joined and takes its share. In the measurement no question waited longer than 37 ms.'); s.wake(); return; }
    say($(root, 'says'), 'Killed. The others wait until they are sure that it is gone.');
    away = s.t + 1700;
    s.after(1700, () => { if (node.up) return; share(); nodes.forEach((x) => x.up && s.hit(x.i)); say($(root, 'says'), 'The others have taken over its concerts. In reality that takes about 17 seconds, and you can choose that.'); });
  }
  buttons.forEach((b, i) => b.addEventListener('click', () => flip(i)));
}

// ── Start ────────────────────────────────────────────────────────────────────

const real = { race, fails, full, asks, timer, stream, every, booked };
const root = (name) => document.querySelector(`[data-scene="${name}"]`);

/** Everything that needs the fonts to draw. */
export async function start() {
  await Promise.all([document.fonts.load('80px Anton'), document.fonts.load('700 19px Mono')]);
  cluster(root('cluster'));
  try {
    const k = await live();
    for (const [name, scene] of Object.entries(real)) scene(root(name), k);
  } catch (why) {
    console.error(why);
    document.documentElement.classList.add('no-live');
  }
}
