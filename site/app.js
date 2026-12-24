'use strict';
const $ = s => document.querySelector(s);
const ACC = ['niebieską', 'czerwoną', 'żółtą'], PL = ['niebieskie', 'czerwone', 'żółte'], NOM = ['niebieska', 'czerwona', 'żółta'];
const GOALS = {
  silver: [[10, 1, 1e-4], 'Pilnuje srebrnej skrzyni (300). Ryzykuje ją tylko wtedy, gdy za 1 punkt procentowy zyska co najmniej 10 na złotą (400).'],
  even: [[1, 1, 1e-4], 'Szansa na złotą skrzynię liczy się tak samo jak szansa na srebrną.'],
  gold: [[1, 10, 1e-4], 'Gra na złotą skrzynię (400), nawet kosztem srebrnej.'],
  avg: [[0, 0, 1], 'Najwyższy średni wynik, bez patrzenia na progi skrzyń.']
};
const col = x => x >> 3, num = x => (x & 7) + 1, mask = a => a.reduce((m, x) => m | 1 << x, 0);
const DECK = 0, HAND = 1, GONE = 2;

// log: przebieg partii do historii; odd: partia wprowadzona od środka, więc niekompletna
const fresh = () => ({ st: Array(24).fill(DECK), hand: [], pts: 0, id: Games.id(), log: [{ d: [], m: null, n: 5 }], odd: false });
let S = fresh(), past = [], future = [], goal = 'silver';
let res = null, id = 0, worker = null, busy = false;

/* zapis – gdy przeglądarka go blokuje, strona po prostu działa bez niego */
const save = () => { try { localStorage.okey = JSON.stringify({ S, goal }); } catch {} };
try {
  const o = JSON.parse(localStorage.okey || 'null');
  if (o?.S?.st?.length === 24 && Array.isArray(o.S.hand)) S = o.S.log ? o.S : { ...fresh(), ...o.S, odd: o.S.st.some(v => v !== DECK) };
  if (GOALS[o?.goal]) goal = o.goal;
} catch {}

const deckCards = () => S.st.flatMap((v, x) => v === DECK ? [x] : []);
const need = () => Math.min(5 - S.hand.length, deckCards().length);
const copy = s => JSON.parse(JSON.stringify(s));

/* karta trzyma swoje miejsce na ręce, a dobrana wchodzi w pierwsze zwolnione – tak jak w grze */
function seat(s) {
  s.slots = (s.slots || Array(5).fill(null)).map(x => s.hand.includes(x) ? x : null);
  for (const x of s.hand) if (!s.slots.includes(x)) s.slots[s.slots.indexOf(null)] = x;
}
function change(fn) { const old = copy(S); fn(S); seat(S); past.push(old); future = []; update(); }
function undo() { if (past.length) { future.push(copy(S)); S = past.pop(); update(); } }
function redo() { if (future.length) { past.push(copy(S)); S = future.pop(); update(); } }

function toggle(x) {
  if (S.st[x] === DECK && S.hand.length >= 5) return flash('Masz już pięć kart. Najpierw zagraj albo wyrzuć.');
  change(s => {
    if (s.st[x] === DECK) {
      s.st[x] = HAND; s.hand.push(x);
      const r = s.log.find(r => r.d.length < r.n); if (r) r.d.push(x); else s.odd = true;
    } else {
      s.st[x] = DECK; s.hand = s.hand.filter(y => y !== x);
      for (const r of s.log) r.d = r.d.filter(y => y !== x);
    }
  });
}
function toggleGone(x) {
  // w grze prawy klik wyrzuca kartę, więc tu przy pełnej ręce też
  if (S.st[x] === HAND && !need() && deckCards().length) return play({ cards: [x], gain: 0 });
  change(s => { s.st[x] = s.st[x] === GONE ? DECK : GONE; s.hand = s.hand.filter(y => y !== x); s.odd = true; });
}
function play(m) {
  change(s => {
    for (const x of m.cards) s.st[x] = GONE;
    s.hand = s.hand.filter(x => !m.cards.includes(x)); s.pts += m.gain;
    s.log.at(-1).m = m.cards; s.log.push({ d: [], m: null, n: Math.min(5 - s.hand.length, s.st.filter(v => v === DECK).length) });
  });
}
const moved = () => S.log.length > 1;
function record() {
  if (S.odd || !moved()) return false;
  let rounds = S.log; const l = rounds.at(-1);
  if (l.d.length < l.n) rounds = rounds.slice(0, -1);      // niedokończone dobieranie pomijamy
  rounds = rounds.map(({ d, m }) => ({ d, m }));
  const key = JSON.stringify(rounds);                      // raz zapisanej partii nie dopisujemy ponownie, nawet po usunięciu
  if (S.saved !== key) { S.saved = key; save(); Games.save({ id: S.id, pts: S.pts, est: res?.moves?.length ? Math.round(res.moves[0].avg * 10) / 10 : undefined, rounds }); }
  return true;
}
let flashT;
function flash(t) { $('#prompt').textContent = t; clearTimeout(flashT); flashT = setTimeout(drawPrompt, 2500); }

/* ---------- obliczenia ---------- */
function compute() {
  id++; res = null;
  busy = false;
  if (need() > 0 || !S.hand.length) return;
  if (!worker) {
    worker = new Worker('worker.js');
    worker.onmessage = e => receive(e.data);
    worker.onerror = () => receive({ id, error: 'Nie udało się uruchomić obliczeń.' });
  }
  busy = true;
  worker.postMessage({ id, goal, deck: mask(deckCards()), hand: mask(S.hand), pts: S.pts, weights: GOALS[goal][0] });
}
function receive(m) {
  if (m.id !== id) return;
  if (m.error) { busy = false; res = { error: m.error }; }
  else if (m.next) { busy = false; res.next = m.next; }
  else res = m;
  drawAdvice();
}

/* ile najwyżej da się jeszcze mieć na koniec partii */
let maxPoints = null;
import('./stats.mjs').then(m => { maxPoints = m.maxPoints; drawAdvice(); });
const ceiling = () => maxPoints ? S.pts + maxPoints([...S.hand, ...deckCards()]) : Infinity;

/* ---------- opisy ---------- */
const pure = c => c.every(x => col(x) === col(c[0]));
function name(m) {
  const c = m.cards;
  if (!m.play) return `Wyrzuć ${ACC[col(c[0])]} ${num(c[0])}`;
  if (pure(c)) return `Zagraj ${PL[col(c[0])]} ${c.map(num).join('-\u2060')}`;
  if (num(c[0]) === num(c[1])) return `Zagraj ${c.map(num).join('-\u2060')}`;
  return `Zagraj ${ACC[col(c[0])]} ${num(c[0])}, ${ACC[col(c[1])]} ${num(c[1])} i ${ACC[col(c[2])]} ${num(c[2])}`;
}
const pct = (p, sure = true) => p > .9995 ? (sure ? '100%' : '>99%') : p < (sure ? 1e-5 : .001) ? '0%' : p < .01 ? '<1%' : p > .99 ? '>99%' : Math.round(p * 100) + '%';
const cardsPl = n => n === 1 ? 'kartę' : n < 5 ? 'karty' : 'kart';
const el = (t, cls, txt) => { const e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const chip = (x, miss) => { const e = el('span', `chip c${col(x)}${miss ? ' miss' : ''}`, num(x)); e.title = `${NOM[col(x)]} ${num(x)}`; e.setAttribute('role', 'img'); e.setAttribute('aria-label', e.title + (miss ? ' (brakuje)' : '')); return e; };
const chips = (a, miss = () => false) => { const s = el('span', 'chips'); a.forEach(x => s.append(chip(x, miss(x)))); return s; };

function why(b, moves) {
  const w = [];
  if (b.play) w.push(`Dostajesz ${b.gain} pkt i dobierasz nowe karty.`);
  const sure = res.exact;
  if (sure && S.pts < 400 && b.p4 > .9995) w.push('Złotą skrzynię masz pewną, jeśli dalej trzymasz się podpowiedzi.');
  else if (sure && S.pts < 300 && b.p3 > .9995) w.push('300 punktów masz pewne, jeśli dalej trzymasz się podpowiedzi.');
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
    const x = S.slots[i];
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
    const saved = record();
    put('p', 'why', `${S.pts >= 400 ? 'To złota skrzynia.' : S.pts >= 300 ? 'To srebrna skrzynia.' : 'To brązowa skrzynia.'} ${saved ? (Games.share ? 'Partia jest w Twojej historii i we wspólnych statystykach.' : 'Partia jest w Twojej historii.') : 'Partia była wprowadzona od środka, więc nie trafia do historii.'}`);
    const b = put('button', 'do', 'Nowa partia'); b.style.marginTop = '1rem'; b.onclick = reset;
  } else {
    const [b, ...rest] = res.moves, sure = res.exact;
    put('h2', '', name(b)); const y = why(b, res.moves); if (y) put('p', 'why', y);
    const o = put('div', 'odds');
    for (const [v, t] of [[pct(b.p3, sure || S.pts >= 300), 'szansa na 300'], [pct(b.p4, sure || S.pts >= 400), 'szansa na 400'], [Math.round(b.avg), 'średni wynik']]) { const d = el('div'); d.append(el('b', '', v), el('span', '', t)); o.append(d); }
    const go = put('button', 'do', b.play ? `Zagrane, +${b.gain} pkt` : 'Wyrzucone, dobieram kartę'); go.onclick = () => play(b);
    const top = ceiling();
    if (top < 300 && moved()) {
      const q = put('div', 'giveup'), end = el('button', '', S.odd ? 'Zacznij nową partię' : `Zakończ i zapisz ${S.pts} pkt`);
      q.append(el('p', '', `300 pkt jest już nieosiągalne: na koniec będzie najwyżej ${top}. Możesz zakończyć partię w grze i zacząć następną.`), end);
      end.onclick = () => { record(); reset(); };
    }
    if (!b.play && !res.next) { put('h3', '', 'Co zrobisz po dobraniu'); put('p', 'why', 'Liczę…'); }
    if (res.next?.length) {
      put('h3', '', 'Co zrobisz po dobraniu');
      const g = new Map();
      for (const n of res.next) { const same = !n.move.play && n.move.cards[0] === n.card, k = same ? 'Wyrzuć ją' : name(n.move); (g.get(k) || g.set(k, []).get(k)).push(n); }
      const rows = [...g].map(([k, a]) => ({ k, a, p3: a.map(n => n.move.p3), p4: a.map(n => n.move.p4) })).sort((x, y) => Math.max(...y.a.map(n => n.move.u)) - Math.max(...x.a.map(n => n.move.u)));
      const all = res.next.every(n => n.exact), span = a => { const lo = pct(Math.min(...a), all), hi = pct(Math.max(...a), all); return lo === hi ? lo : `${lo.replace('%', '')}–${hi}`; };
      f.append(table(['Karta', 'Ruch', '300', '400'], rows.map(r => [chips(r.a.map(n => n.card)), r.k, span(r.p3), span(r.p4)]))); f.lastChild.className = 'next';
    }
    const t = targets(b);
    if (t.length) { put('h3', '', 'Na co czekasz'); f.append(table(['Układ (blade karty są w talii)', 'Punkty'], t.map(z => [chips(z.t, x => !z.hand.includes(x)), String(z.v)]))); }
    if (rest.length) {
      put('h3', '', 'Inne ruchy');
      f.append(table(['Jeśli wolisz inaczej, kliknij', '300', '400', 'Średnia'], rest.slice(0, 5).map(m => { const k = el('button', '', name(m)); k.onclick = () => play(m); return [k, pct(m.p3, sure), pct(m.p4, sure), String(Math.round(m.avg))]; })));
    }
put('p', 'status', sure ? 'Wynik dokładny.' : 'Szanse z modelu, mogą się różnić o kilka punktów procentowych. Ta podpowiedź już się nie zmieni.');
  }
  A.replaceChildren(f);
}
function update() {
  save(); clearTimeout(flashT);
  $('#pts').value = S.pts; $('#deckn').textContent = deckCards().length;
  $('#undo').disabled = !past.length; $('#redo').disabled = !future.length;
  compute(); drawPrompt(); drawAdvice();
}
const over = () => !deckCards().length && res && !res.moves?.length || !deckCards().length && !S.hand.length;
function reset() { change(s => Object.assign(s, fresh())); }
function newGame() {
  if (!moved() || S.odd || over()) return reset();
  $('#asktxt').textContent = `Partia nie jest skończona, masz ${S.pts} pkt. Jeśli odebrałeś już skrzynię w grze, zapisz wynik. Jeśli to była pomyłka lub próba, odrzuć.`;
  $('#ask').returnValue = ''; $('#ask').showModal();
}
$('#ask').onclose = e => { const v = e.target.returnValue; if (v === 'save') { record(); reset(); } else if (v === 'drop') reset(); };

/* ---------- start ---------- */
for (let x = 0; x < 24; x++) {
  const b = el('button', 'card', num(x));
  b.onclick = () => S.st[x] === GONE ? toggleGone(x) : toggle(x);
  b.oncontextmenu = e => { e.preventDefault(); toggleGone(x); };
  $('#board').append(b);
}
$('#undo').onclick = undo; $('#redo').onclick = redo; $('#new').onclick = newGame;
$('#pts').onchange = e => { const v = Math.max(0, Math.round((+e.target.value || 0) / 10) * 10); change(s => { s.pts = v; s.odd = true; }); };
addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.target.id === 'pts') return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); } else if (k === 'y' || k === 'z') { e.preventDefault(); redo(); }
});
const goalText = () => { $('#goaltxt').textContent = GOALS[goal][1]; };
document.querySelectorAll('[name=goal]').forEach(r => { r.checked = r.value === goal; r.onchange = () => { goal = r.value; goalText(); update(); }; });
goalText(); seat(S); update(); Games.sync();
