'use strict';
const $ = s => document.querySelector(s);
const ACC = ['niebieską', 'czerwoną', 'żółtą'], PL = ['niebieskie', 'czerwone', 'żółte'], NOM = ['niebieska', 'czerwona', 'żółta'];
const GOALS = {
  silver: [[100, 1, 1e-4], 'Największa szansa na srebrną skrzynię (300), a przy równych szansach na złotą (400).'],
  even: [[1, 1, 1e-4], 'Szansa na złotą skrzynię liczy się tak samo jak szansa na srebrną.'],
  gold: [[1, 100, 1e-4], 'Największa szansa na złotą skrzynię (400), nawet kosztem pewnych 300.'],
  avg: [[0, 0, 1], 'Najwyższy średni wynik, bez patrzenia na progi skrzyń.']
};
const col = x => x >> 3, num = x => (x & 7) + 1, mask = a => a.reduce((m, x) => m | 1 << x, 0);
const DECK = 0, HAND = 1, GONE = 2;

const fresh = () => ({ st: Array(24).fill(DECK), hand: [], pts: 0 });
let S = fresh(), past = [], future = [], goal = 'silver';
let res = null, id = 0, quick = null, deep = null, busy = { quick: false, deep: false };

/* zapis – gdy przeglądarka go blokuje, strona po prostu działa bez niego */
const save = () => { try { localStorage.okey = JSON.stringify({ S, goal }); } catch {} };
try {
  const o = JSON.parse(localStorage.okey || 'null');
  if (o?.S?.st?.length === 24 && Array.isArray(o.S.hand)) S = o.S;
  if (GOALS[o?.goal]) goal = o.goal;
} catch {}

const deckCards = () => S.st.flatMap((v, x) => v === DECK ? [x] : []);
const need = () => Math.min(5 - S.hand.length, deckCards().length);
const copy = s => ({ st: [...s.st], hand: [...s.hand], pts: s.pts });

function change(fn) { const old = copy(S); fn(S); past.push(old); future = []; update(); }
function undo() { if (past.length) { future.push(copy(S)); S = past.pop(); update(); } }
function redo() { if (future.length) { past.push(copy(S)); S = future.pop(); update(); } }

function toggle(x) {
  if (S.st[x] === DECK && S.hand.length >= 5) return flash('Masz już pięć kart. Najpierw zagraj albo wyrzuć.');
  change(s => {
    if (s.st[x] === DECK) { s.st[x] = HAND; s.hand.push(x); }
    else { s.st[x] = DECK; s.hand = s.hand.filter(y => y !== x); }
  });
}
function toggleGone(x) {
  change(s => { s.st[x] = s.st[x] === GONE ? DECK : GONE; s.hand = s.hand.filter(y => y !== x); });
}
function play(m) {
  change(s => { for (const x of m.cards) s.st[x] = GONE; s.hand = s.hand.filter(x => !m.cards.includes(x)); s.pts += m.gain; });
}
let flashT;
function flash(t) { $('#prompt').textContent = t; clearTimeout(flashT); flashT = setTimeout(drawPrompt, 2500); }

/* ---------- obliczenia ---------- */
function stop(w) { if (w === 'quick') { quick?.terminate(); quick = null; } else { deep?.terminate(); deep = null; } busy[w] = false; }
function ask(which) {
  const w = new Worker('worker.js');
  w.onmessage = e => receive(which, e.data);
  w.onerror = () => receive(which, { id, error: 'Nie udało się uruchomić obliczeń.' });
  return w;
}
function compute() {
  id++; res = null;
  if (busy.quick) stop('quick');
  if (busy.deep) stop('deep');
  if (need() > 0 || !S.hand.length) return;
  // do 15 kart liczymy dokładnie; przy 15 z większej liczby wynik bywa mylący, więc wtedy od razu 16
  send('quick', [16], 23);
}
function send(which, totals, log2) {
  if (which === 'quick') quick ||= ask(which); else deep ||= ask(which);
  busy[which] = true;
  (which === 'quick' ? quick : deep).postMessage({ id, totals, log2, deck: mask(deckCards()), hand: mask(S.hand), pts: S.pts, weights: GOALS[goal][0] });
}
function receive(which, m) {
  if (m.id !== id) return;
  if (m.error) { busy[which] = false; if (which === 'quick') res = { error: m.error }; return drawAdvice(); }
  if (m.done) {
    busy[which] = false;
    // dokładniejsze liczenie potrzebuje ok. 340 MB pamięci – pomijamy je na telefonach
    if (which === 'quick' && !res.exact && matchMedia('(pointer:fine)').matches && (navigator.deviceMemory || 8) >= 4) send('deep', [17], 24);
    else if (which === 'deep') stop('deep');
    return drawAdvice();
  }
  if (!m.next && res?.next && res.moves[0]?.cards + '' === m.moves[0]?.cards + '') m.next = res.next;
  res = m; drawAdvice();
}

/* ---------- opisy ---------- */
const pure = c => c.every(x => col(x) === col(c[0]));
function name(m) {
  const c = m.cards;
  if (!m.play) return `Wyrzuć ${ACC[col(c[0])]} ${num(c[0])}`;
  if (pure(c)) return `Zagraj ${PL[col(c[0])]} ${c.map(num).join('-\u2060')}`;
  if (num(c[0]) === num(c[1])) return `Zagraj ${c.map(num).join('-\u2060')}`;
  return `Zagraj ${ACC[col(c[0])]} ${num(c[0])}, ${ACC[col(c[1])]} ${num(c[1])} i ${ACC[col(c[2])]} ${num(c[2])}`;
}
const pct = p => p > .9995 ? '100%' : p < 1e-5 ? '0%' : p < .01 ? '<1%' : p > .99 ? '>99%' : Math.round(p * 100) + '%';
const cardsPl = n => n === 1 ? 'kartę' : n < 5 ? 'karty' : 'kart';
const el = (t, cls, txt) => { const e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const chip = (x, miss) => { const e = el('span', `chip c${col(x)}${miss ? ' miss' : ''}`, num(x)); e.title = `${NOM[col(x)]} ${num(x)}`; e.setAttribute('role', 'img'); e.setAttribute('aria-label', e.title + (miss ? ' (brakuje)' : '')); return e; };
const chips = (a, miss = () => false) => { const s = el('span', 'chips'); a.forEach(x => s.append(chip(x, miss(x)))); return s; };

function why(b, moves) {
  const w = [];
  if (b.play) w.push(`Dostajesz ${b.gain} pkt i dobierasz nowe karty.`);
  if (S.pts < 400 && b.p4 > .9995) w.push('Złotą skrzynię masz pewną, jeśli dalej trzymasz się podpowiedzi.');
  else if (S.pts < 300 && b.p3 > .9995) w.push('300 punktów masz pewne, jeśli dalej trzymasz się podpowiedzi.');
  const big = moves.filter(m => m.play && m.gain > (b.gain || 0)).sort((x, y) => y.gain - x.gain)[0];
  if (big) w.push(`Możesz też ${name(big).replace('Zagraj', 'zagrać')} za ${big.gain} pkt, ale szanse są wtedy mniejsze.`);
  return w.join(' ');
}
/* układy jednokolorowe, na które warto czekać po wykonaniu ruchu */
function targets(b) {
  const hand = S.hand.filter(x => !b.cards.includes(x)), out = [];
  for (let c = 0; c < 3; c++) for (let n = 0; n < 6; n++) {
    const t = [0, 1, 2].map(i => c * 8 + n + i), have = t.filter(x => hand.includes(x)).length;
    if (have && t.every(x => hand.includes(x) || S.st[x] === DECK)) out.push({ t, have, v: 50 + n * 10, hand });
  }
  return out.sort((a, b) => b.have - a.have || b.v - a.v).slice(0, 4);
}

/* ---------- rysowanie ---------- */
function drawPrompt() {
  const n = need(), started = S.st.some(v => v !== DECK);
  $('#prompt').textContent = n > 0 ? (started ? `Kliknij na planszy ${n === 1 ? 'dobraną kartę' : `${n} ${n < 5 ? 'dobrane karty' : 'dobranych kart'}`}.` : 'Kliknij na planszy pięć kart z ręki.') : '';
}
function drawTable() {
  const h = $('#hand'); h.replaceChildren();
  const pick = res?.moves?.[0]?.cards || [];
  for (let i = 0; i < 5; i++) {
    const x = S.hand[i];
    if (x == null) { h.append(el('div', 'slot')); continue; }
    const b = el('button', `card c${col(x)}${pick.includes(x) ? ' pick' : ''}`, num(x));
    b.setAttribute('aria-label', `Na ręce: ${NOM[col(x)]} ${num(x)}. Kliknij, aby oddać do talii.`);
    b.onclick = () => toggle(x); b.oncontextmenu = e => { e.preventDefault(); toggleGone(x); };
    h.append(b);
  }
  [...$('#board').children].forEach((b, x) => {
    b.className = `card c${col(x)}${S.st[x] === HAND ? ' in' : S.st[x] === GONE ? ' gone' : ''}`;
    b.setAttribute('aria-label', `${NOM[col(x)]} ${num(x)}, ${['w talii', 'na ręce', 'zużyta'][S.st[x]]}`);
  });
}
function table(head, rows) {
  const t = el('table'), tr = el('tr'); head.forEach(h => tr.append(el('th', '', h))); t.append(tr);
  rows.forEach(r => { const q = el('tr'); r.forEach(c => { const d = el('td'); d.append(c); q.append(d); }); t.append(q); });
  return t;
}
function drawAdvice() {
  drawTable();
  const A = $('#advice'); const f = document.createDocumentFragment();
  const put = (t, c, x) => { const e = el(t, c, x); f.append(e); return e; };
  if (need() > 0 || !S.hand.length && deckCards().length) {
    const n = need();
    put('h2', '', S.st.some(v => v !== DECK) ? `Zaznacz ${n === 1 ? 'dobraną kartę' : 'dobrane karty'}` : 'Zaznacz swoje karty');
    put('p', 'why', S.st.some(v => v !== DECK) ? `Czekam na ${n} ${cardsPl(n)}.` : 'Kliknij pięć kart, które widzisz w grze. Najlepszy ruch pojawi się tutaj.');
  } else if (res?.error) {
    put('h2', '', 'Nie mogę policzyć ruchu'); put('p', 'why', `${res.error} Odśwież stronę. Karty zostaną zapamiętane.`);
  } else if (!res && S.hand.length) { put('h2', '', 'Liczę…'); }
  else if (!res?.moves.length) {
    put('h2', '', `Koniec partii: ${S.pts} pkt`);
    put('p', 'why', S.pts >= 400 ? 'To złota skrzynia.' : S.pts >= 300 ? 'To srebrna skrzynia.' : 'To brązowa skrzynia.');
    const b = put('button', 'do', 'Nowa partia'); b.style.marginTop = '1rem'; b.onclick = newGame;
  } else {
    const [b, ...rest] = res.moves;
    put('h2', '', name(b)); const y = why(b, res.moves); if (y) put('p', 'why', y);
    const o = put('div', 'odds');
    for (const [v, t] of [[pct(b.p3), 'szansa na 300'], [pct(b.p4), 'szansa na 400'], [Math.round(b.avg), 'średni wynik']]) { const d = el('div'); d.append(el('b', '', v), el('span', '', t)); o.append(d); }
    const go = put('button', 'do', b.play ? `Zagrane, +${b.gain} pkt` : 'Wyrzucone, dobieram kartę'); go.onclick = () => play(b);
    if (res.next?.length) {
      put('h3', '', 'Co zrobisz po dobraniu');
      const g = new Map();
      for (const n of res.next) { const same = !n.move.play && n.move.cards[0] === n.card, k = same ? 'Wyrzuć ją' : name(n.move); (g.get(k) || g.set(k, []).get(k)).push(n); }
      const rows = [...g].map(([k, a]) => ({ k, a, p3: a.map(n => n.move.p3), p4: a.map(n => n.move.p4) })).sort((x, y) => Math.max(...y.a.map(n => n.move.u)) - Math.max(...x.a.map(n => n.move.u)));
      const span = a => { const lo = pct(Math.min(...a)), hi = pct(Math.max(...a)); return lo === hi ? lo : `${lo.replace('%', '')}–${hi}`; };
      f.append(table(['Karta', 'Ruch', '300', '400'], rows.map(r => [chips(r.a.map(n => n.card)), r.k, span(r.p3), span(r.p4)]))); f.lastChild.className = 'next';
    }
    const t = targets(b);
    if (t.length) { put('h3', '', 'Na co czekasz'); f.append(table(['Układ (blade karty są w talii)', 'Punkty'], t.map(z => [chips(z.t, x => !z.hand.includes(x)), String(z.v)]))); }
    if (rest.length) {
      put('h3', '', 'Inne ruchy');
      f.append(table(['Jeśli wolisz inaczej, kliknij', '300', '400', 'Średnia'], rest.slice(0, 5).map(m => { const k = el('button', '', name(m)); k.onclick = () => play(m); return [k, pct(m.p3), pct(m.p4), String(Math.round(m.avg))]; })));
    }
    const calc = busy.quick || busy.deep;
    put('p', 'status', res.exact ? (calc ? 'Wynik dokładny, uzupełniam szczegóły…' : 'Wynik dokładny.') : `Wynik ostrożny: prawdziwe szanse są co najmniej takie.${calc ? ' Doprecyzowuję, możesz już grać…' : ''}`);
  }
  A.replaceChildren(f);
}
function update() {
  save(); clearTimeout(flashT);
  $('#pts').value = S.pts; $('#deckn').textContent = deckCards().length;
  $('#undo').disabled = !past.length; $('#redo').disabled = !future.length;
  compute(); drawPrompt(); drawAdvice();
}
function newGame() { change(s => Object.assign(s, fresh())); }

/* ---------- start ---------- */
for (let x = 0; x < 24; x++) {
  const b = el('button', 'card', num(x));
  b.onclick = () => S.st[x] === GONE ? toggleGone(x) : toggle(x);
  b.oncontextmenu = e => { e.preventDefault(); toggleGone(x); };
  $('#board').append(b);
}
$('#undo').onclick = undo; $('#redo').onclick = redo; $('#new').onclick = newGame;
$('#pts').onchange = e => { const v = Math.max(0, Math.round((+e.target.value || 0) / 10) * 10); change(s => { s.pts = v; }); };
addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.target.id === 'pts') return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); } else if (k === 'y' || k === 'z') { e.preventDefault(); redo(); }
});
const goalText = () => { $('#goaltxt').textContent = GOALS[goal][1]; };
document.querySelectorAll('[name=goal]').forEach(r => { r.checked = r.value === goal; r.onchange = () => { goal = r.value; goalText(); update(); }; });
goalText(); update();
