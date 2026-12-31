// The search, and the list of pages on a small screen.
const up = document.body.dataset.up, input = document.querySelector('search input'), list = document.querySelector('#found');
const side = document.querySelector('.side');
if (matchMedia('(max-width: 56rem)').matches) side.open = false;

let rows;
const load = () => (rows ??= fetch(`${up}docs/search.json`).then((r) => { if (!r.ok) throw new Error(`search.json: ${r.status}`); return r.json(); }).then((all) => all.map(([page, part, at, words]) => ({ page, part, at, words, low: words.toLowerCase(), head: `${page} ${part}`.toLowerCase() }))));
input.addEventListener('focus', () => load().catch(() => {}));

function match(all, asked) {
  const want = asked.toLowerCase().split(/\s+/).filter(Boolean);
  if (!want.length) return [];
  return all
    .map((r) => ({ r, points: want.every((w) => r.head.includes(w) || r.low.includes(w)) ? want.reduce((sum, w) => sum + (r.head.includes(w) ? 20 : 0) + Math.min(5, r.low.split(w).length - 1), 0) : 0 }))
    .filter((x) => x.points).sort((a, b) => b.points - a.points).slice(0, 12)
    .map(({ r }) => { const i = Math.max(0, r.low.indexOf(want[0]) - 40); return { ...r, near: `${i ? '…' : ''}${r.words.slice(i, i + 110)}…` }; });
}

let turn = 0;
input.addEventListener('input', async () => {
  const mine = ++turn;
  let items;
  try {
    const hits = match(await load(), input.value);
    items = hits.map((h) => {
      const a = document.createElement('a'), small = document.createElement('small');
      a.href = `${up}docs/${h.at}`;
      a.textContent = h.part ? `${h.page}: ${h.part}` : h.page;
      small.textContent = h.near;
      a.append(small);
      return a;
    });
    if (!items.length) { const p = document.createElement('p'); p.textContent = 'Nothing found. Try a single word.'; items = [p]; }
  } catch { const p = document.createElement('p'); p.textContent = 'The search could not be loaded. Are you offline?'; items = [p]; rows = undefined; }
  if (mine !== turn) return;
  list.replaceChildren(...items.map((x) => { const li = document.createElement('li'); li.append(x); return li; }));
  list.hidden = !input.value.trim();
});
const box = document.querySelector('search');
box.addEventListener('keydown', (e) => {
  const all = [...list.querySelectorAll('a')], now = all.indexOf(document.activeElement);
  if (e.key === 'Escape') { list.hidden = true; input.focus(); }
  if (e.key === 'ArrowDown' && all.length) { e.preventDefault(); all[Math.min(now + 1, all.length - 1)].focus(); }
  if (e.key === 'ArrowUp' && now >= 0) { e.preventDefault(); (all[now - 1] ?? input).focus(); }
  if (e.key === 'Enter' && document.activeElement === input && all[0]) all[0].click();
});
list.addEventListener('click', (e) => { if (e.target.closest('a')) list.hidden = true; });
document.addEventListener('click', (e) => { if (!box.contains(e.target)) list.hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); } });
