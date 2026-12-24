import { replay, add, empty, fairness, chest, MIN_GAMES } from './stats.mjs';
const $ = s => document.querySelector(s);
const el = (t, cls, txt) => { const e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const NAMES = { gold: 'złote', silver: 'srebrne', bronze: 'brązowe' }, ONE = { gold: 'Złota', silver: 'Srebrna', bronze: 'Brązowa' };
const CARD = ['niebieska', 'czerwona', 'żółta'];
const nf = (x, d = 0) => x.toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
const form = (n, a, b, c) => n === 1 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c;
const games = n => `${nf(n)} ${form(n, 'partia', 'partie', 'partii')}`;

function verdict(a, f) {
  if (f.verdict === 'few') { const k = MIN_GAMES - a.games; return ['Za wcześnie na ocenę talii', `Potrzeba co najmniej ${MIN_GAMES} partii. Brakuje jeszcze ${k}.`]; }
  if (f.verdict === 'fair') return ['Karty wyglądają na rozdawane uczciwie', 'Nic nie odbiega od tego, co daje zwykły przypadek.'];
  if (f.verdict === 'odd') return ['Małe odchylenie, może być przypadkiem', 'Dopisz więcej partii. Jeśli to przypadek, odchylenie zniknie.'];
  return ['Karty nie wyglądają na losowe', 'Przy uczciwej talii taki wynik zdarza się rzadziej niż raz na 1000.'];
}
function show(out, a) {
  out.replaceChildren();
  if (!a.games) { out.append(el('p', 'why', 'Nie ma jeszcze żadnej skończonej partii. Rozegraj ją do końca z podpowiedziami, a pojawi się tutaj.')); return; }
  out.append(el('p', 'why', `${games(a.games)}, średnio ${nf(a.sum / a.games)} pkt, najlepszy wynik ${a.best} pkt.`));
  if (a.early) out.append(el('p', 'status', `${games(a.early)} ${form(a.early, 'zakończona', 'zakończone', 'zakończonych')} wcześniej. Do średniej liczy się ich przewidywany wynik końcowy.`));
  const bar = el('div', 'bar'), leg = el('dl', 'chests');
  for (const k of ['gold', 'silver', 'bronze']) {
    if (a[k]) { const s = el('span', k); s.style.flexGrow = a[k]; bar.append(s); }
    const d = el('div', k); d.append(el('dt', '', NAMES[k]), el('dd', '', nf(a[k])), el('dd', 'pc', `${nf(a[k] / a.games * 100)}%`)); leg.append(d);
  }
  bar.setAttribute('aria-hidden', 'true'); out.append(bar, leg);
  const f = fairness(a), [h, t] = verdict(a, f), v = el('div', `verdict ${f.verdict}`);
  v.append(el('h3', '', h), el('p', '', t)); out.append(v);
  const t1 = el('table'), row = (...c) => { const r = el('tr'); c.forEach(x => r.append(el('td', '', x))); t1.append(r); };
  const hd = el('tr'); ['', 'Było', 'Uczciwie'].forEach(x => hd.append(el('th', '', x))); t1.append(hd);
  row('Dobrana karta od razu dała układ w jednym kolorze', nf(a.hits), `ok. ${nf(a.exp, a.exp < 10 ? 1 : 0)}`);
  if (f.verdict !== 'few') {
    let x = 0; a.dev.forEach((d, i) => { if (Math.abs(d) > Math.abs(a.dev[x])) x = i; });
    row(`Średnie miejsce w talii: ${CARD[x >> 3]} ${(x & 7) + 1} (największe odchylenie)`, nf(12.5 + a.dev[x] / a.games, 1), '12,5');
  }
  out.append(t1, el('h3', '', 'Jak często karta trafia na pierwszą rękę'));
  const g = el('div', 'heat');
  a.first.forEach((n, i) => { const c = el('span', `c${i >> 3}`); c.append(el('b', '', (i & 7) + 1), el('i', '', `${nf(n / a.games * 100)}%`)); c.title = `${CARD[i >> 3]} ${(i & 7) + 1}: ${n} razy`; g.append(c); });
  out.append(g, el('p', 'status', 'Przy uczciwej talii każda dąży do 21%. Przy małej liczbie partii duże różnice są normalne.'));
}
async function every() {
  const out = $('#every .out');
  try { const r = await fetch('api/stats'); if (!r.ok) throw 0; show(out, await r.json()); }
  catch { out.replaceChildren(el('p', 'why', 'Nie udało się wczytać wspólnych statystyk. Odśwież stronę za chwilę.')); }
}
let limit = 20;
function mine() {
  const all = Games.all(), ok = all.map(g => [g, replay(g)]).filter(x => x[1]);
  show($('#mine .out'), ok.reduce((a, x) => add(a, x[1]), empty()));
  const L = $('#list'); L.replaceChildren(); L.hidden = !ok.length; if (!ok.length) return;
  L.append(el('h2', '', 'Ostatnie partie'));
  const t = el('table'), h = el('tr'); ['Kiedy', 'Skrzynia', 'Punkty', ''].forEach(x => h.append(el('th', '', x))); t.append(h);
  for (const [g] of ok.slice(-limit).reverse()) {
    const r = el('tr'), b = el('button', '', 'Usuń'), k = el('td'); k.append(el('span', `dot ${chest(g.pts)}`), ONE[chest(g.pts)]);
    b.setAttribute('aria-label', `Usuń partię: ${g.pts} pkt`);
    b.onclick = async () => {
      if (b.textContent === 'Usuń') { b.textContent = 'Na pewno usunąć?'; setTimeout(() => { b.textContent = 'Usuń'; }, 4000); return; }
      try { await Games.remove(g); mine(); every(); } catch { b.textContent = 'Brak połączenia, spróbuj później'; }
    };
    const d = el('td'); d.append(b);
    r.append(el('td', '', new Date(g.at).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })), k, el('td', '', String(g.pts)), d); t.append(r);
  }
  L.append(t);
  if (ok.length > limit) { const m = el('button', 'more', 'Pokaż więcej'); m.onclick = () => { limit += 50; mine(); }; L.append(m); }
}
$('#share').checked = Games.share; $('#share').onchange = e => { Games.share = e.target.checked; };
mine(); Games.sync().finally(every);
