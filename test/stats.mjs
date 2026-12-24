// node test/stats.mjs – czy test uczciwości nie oskarża uczciwej talii i czy wykrywa oszukaną
import { replay, add, empty, fairness, gain, chi2, maxPoints } from '../site/stats.mjs';
import assert from 'node:assert';
assert(Math.abs(chi2(35.172, 23) - .05) < 1e-4 && Math.abs(chi2(3.8415, 1) - .05) < 1e-4);
assert.deepEqual([[0, 1, 2], [5, 6, 7], [5, 14, 23], [7, 15, 23], [0, 8, 16], [0, 1, 3], [0, 8, 1], [4]].map(gain), [50, 100, 60, 90, 20, -1, -1, 0]);
// układ z prawdziwej partii: z czerwoną 3 da się dołożyć jeszcze 2-3-4 za 20
assert.equal(maxPoints([15, 10, 22, 5, 21, 1, 3, 8, 14, 17, 20]), 170);
assert.equal(maxPoints([15, 22, 5, 21, 1, 3, 8, 14, 17, 20]), 150);
const triples = []; for (let a = 0; a < 24; a++) for (let b = 0; b < 24; b++) for (let c = 0; c < 24; c++) if (a !== b && b !== c && a !== c && (a & 7) <= (b & 7) && (b & 7) <= (c & 7) && gain([a, b, c]) > 0) triples.push([a, b, c]);
export function play(rig, stopEarly) {
  let deck = [...Array(24).keys()], hand = [], pts = 0; const rounds = [];
  const draw = () => {
    let i = Math.random() * deck.length | 0;
    if (rig === 'need' && Math.random() < .3) { // co trzecią potrzebną kartę gra losuje ponownie
      const x = deck[i], h = new Set(hand); if ([[-2, -1], [-1, 1], [1, 2]].some(([a, b]) => (x & 7) + a >= 0 && (x & 7) + b <= 7 && h.has(x + a) && h.has(x + b))) i = Math.random() * deck.length | 0;
    }
    if (rig === 'order' && (deck[i] & 7) === 7 && Math.random() < .3) i = Math.random() * deck.length | 0;
    return deck.splice(i, 1)[0];
  };
  for (;;) {
    const d = [], before = [...hand]; while (before.length + d.length < 5 && deck.length) d.push(draw());
    hand.push(...d); const t = triples.filter(t => t.every(x => hand.includes(x))).sort((a, b) => gain(b) - gain(a))[0];
    if (!t && !deck.length || stopEarly && rounds.length > 5 && pts < 100) { rounds.push({ d, m: null }); break; }
    const near = x => hand.filter(y => y !== x && x >> 3 === y >> 3 && Math.abs(x - y) < 3).length;
    const m = t && (gain(t) >= 50 || !deck.length) ? t : [[...hand].sort((a, b) => near(a) - near(b) || a % 8 - b % 8)[0]];
    if (!deck.length && m.length === 1) { rounds.push({ d, m: null }); break; }
    pts += gain(m); hand = hand.filter(x => !m.includes(x)); rounds.push({ d, m });
  }
  return { pts, rounds };
}
if (process.argv[1].endsWith('stats.mjs')) {
  for (const [name, rig, stop, n, sets] of [['uczciwa', 0, 0, 40, 1500], ['uczciwa, słabe partie przerywane', 0, 1, 40, 1500], ['uczciwa', 0, 0, 400, 300], ['ukrywa potrzebne', 'need', 0, 100, 200], ['ukrywa potrzebne', 'need', 0, 1000, 60], ['ósemki później', 'order', 0, 1000, 60]]) {
    const c = { fair: 0, odd: 0, unfair: 0, few: 0 }; let a5 = 0, b5 = 0;
    for (let s = 0; s < sets; s++) { const a = empty(); for (let i = 0; i < n; i++) { const r = replay(play(rig, stop)); assert(r); add(a, r); } const f = fairness(a); c[f.verdict]++; a5 += f.pNeed < .05; b5 += f.pOrder < .05; }
    console.log(`${name}, ${n} partii: w porządku ${(c.fair / sets * 100).toFixed(1)}%, odchylenie ${(c.odd / sets * 100).toFixed(1)}%, nieuczciwa ${(c.unfair / sets * 100).toFixed(1)}%  (testy osobno <5%: ${(a5 / sets * 100).toFixed(1)}%, ${(b5 / sets * 100).toFixed(1)}%)`);
  }
}
