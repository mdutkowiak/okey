// Wspólne dla strony i serwera: sprawdzanie zapisu partii i statystyka uczciwości.
// Partia: { pts, rounds: [{ d: [dobrane karty], m: [zagrane lub wyrzucone] }] }, karta = kolor*8 + numer-1.
const col = x => x >> 3, num = x => x & 7;

export function gain(c) {
  if (c.length === 1) return 0;
  if (c.length !== 3) return -1;
  const n = c.map(num).sort((a, b) => a - b), same = c.every(x => col(x) === col(c[0]));
  if (n[0] === n[2]) return new Set(c.map(col)).size === 3 ? n[0] * 10 + 20 : -1;
  if (n[1] !== n[0] + 1 || n[2] !== n[1] + 1) return -1;
  return n[0] * 10 + (same ? 50 : 10);
}

/* karty z talii, które z ręką od razu dają układ w jednym kolorze */
function wanted(hand, deck) {
  const h = new Set(hand);
  return deck.filter(x => [[-2, -1], [-1, 1], [1, 2]].some(([a, b]) =>
    num(x) + a >= 0 && num(x) + b <= 7 && h.has(x + a) && h.has(x + b)));
}

/* wszystkie układy zawarte w kartach */
const SETS = [];
for (let n = 0; n < 8; n++) {
  if (n < 6) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3; c++) SETS.push([a * 8 + n, b * 8 + n + 1, c * 8 + n + 2]);
  SETS.push([n, n + 8, n + 16]);
}
const TRIPLES = SETS.map(c => ({ m: c.reduce((m, x) => m | 1 << x, 0), v: gain(c) }));

/* Najwięcej punktów, jakie da się jeszcze ułożyć z tych kart (przy ponad 16 kartach: szybkie górne ograniczenie). */
export function maxPoints(cards) {
  if (cards.length > 16) return Math.floor(cards.length / 3) * 100;
  const memo = new Map();
  const go = m => {
    if (!m) return 0;
    if (memo.has(m)) return memo.get(m);
    const low = m & -m; let b = go(m ^ low);
    for (const t of TRIPLES) if (t.m & low && (t.m & m) === t.m) b = Math.max(b, t.v + go(m ^ t.m));
    memo.set(m, b); return b;
  };
  return go(cards.reduce((m, x) => m | 1 << x, 0));
}

/* Odtwarza partię. Zwraca null, gdy zapis łamie zasady gry. */
export function replay(g) {
  if (!g || !Array.isArray(g.rounds) || !g.rounds.length || g.rounds.length > 24) return null;
  const deck = new Set(Array.from({ length: 24 }, (_, i) => i)), rank = Array(24).fill(0);
  let hand = [], pts = 0, seen = 0, hits = 0, exp = 0, vari = 0, moves = 0;
  for (const [i, r] of g.rounds.entries()) {
    if (!r || !Array.isArray(r.d) || !(r.m === null || Array.isArray(r.m))) return null;
    const n = deck.size, k = Math.min(5 - hand.length, n);
    if (r.d.length !== k || new Set(r.d).size !== k || r.d.some(x => !Number.isInteger(x) || !deck.has(x))) return null;
    if (k) {
      const w = wanted(hand, [...deck]), p = w.length / n;
      hits += r.d.filter(x => w.includes(x)).length; exp += k * p;
      if (n > 1) vari += k * p * (1 - p) * (n - k) / (n - 1);
      for (const x of r.d) { rank[x] = seen + (k + 1) / 2; deck.delete(x); }
      seen += k; hand.push(...r.d);
    }
    if (r.m === null) { if (i !== g.rounds.length - 1) return null; break; }
    const v = gain(r.m);
    if (v < 0 || new Set(r.m).size !== r.m.length || r.m.some(x => !hand.includes(x))) return null;
    if (r.m.length === 1 && !deck.size) return null;
    pts += v; moves++; hand = hand.filter(x => !r.m.includes(x));
  }
  if (!moves || pts !== g.pts) return null;
  // nieodkryte karty dostają średnią pozycję reszty talii, więc przerwane partie nie zafałszowują wyniku
  for (const x of deck) rank[x] = seen + (deck.size + 1) / 2;
  // Partia przerwana: do średniej liczy się przewidywany wynik końcowy (est), bo same 90 pkt by ją zaniżyło,
  // a pominięcie słabych partii by ją zawyżyło.
  const left = [...hand, ...deck], early = deck.size > 0 || TRIPLES.some(t => hand.filter(x => t.m >> x & 1).length === 3);
  let score = pts;
  if (early && g.est !== undefined) {
    if (typeof g.est !== 'number' || !(g.est >= pts && g.est <= pts + maxPoints(left) + .5)) return null;
    score = g.est;
  }
  return { pts, early, score, first: g.rounds[0].d, rank, hits, exp, vari };
}

/* Publiczny skrót identyfikatora partii (53 bity ze 122). Sam identyfikator pozwala usunąć partię, więc serwer go nie ujawnia. */
export function tag(id) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < id.length; i++) { const c = id.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909);
  b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export const chest = p => p >= 400 ? 'gold' : p >= 300 ? 'silver' : 'bronze';

export function empty() {
  return { games: 0, gold: 0, silver: 0, bronze: 0, sum: 0, early: 0, best: 0, first: Array(24).fill(0), dev: Array(24).fill(0), spread: 0, hits: 0, exp: 0, vari: 0 };
}
export function add(a, r) {
  a.games++; a[chest(r.pts)]++; a.sum += r.score; a.early += r.early ? 1 : 0; a.best = Math.max(a.best, r.pts);
  for (const x of r.first) a.first[x]++;
  let v = 0;
  r.rank.forEach((k, x) => { a.dev[x] += k - 12.5; v += (k - 12.5) ** 2; });
  a.spread += v / 24; a.hits += r.hits; a.exp += r.exp; a.vari += r.vari;
  return a;
}

/* ---- prawdopodobieństwa ---- */
function gammaln(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, .001208650973866179, -5.395239384953e-6]; let y = x, t = x + 5.5; t -= (x + .5) * Math.log(t); let s = 1.000000000190015; for (const k of c) s += k / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
/* P(chi² z df stopniami > x) */
export function chi2(x, df) {
  const a = df / 2; x /= 2; if (x <= 0) return 1;
  const f = Math.exp(-x + a * Math.log(x) - gammaln(a));
  if (x < a + 1) { let s = 1 / a, t = s; for (let n = 1; n < 1000 && t > s * 1e-12; n++) s += t *= x / (a + n); return Math.max(0, 1 - s * f); }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 1000; i++) { const an = -i * (i - a); b += 2; d = 1 / (an * d + b); c = b + an / c; const e = d * c; h *= e; if (Math.abs(e - 1) < 1e-12) break; }
  return f * h;
}

export const MIN_GAMES = 30;
/* Dwa testy: czy potrzebne karty przychodzą tak często, jak powinny, i czy któraś karta przychodzi za wcześnie lub za późno. */
export function fairness(a) {
  const z = a.vari ? (a.hits - a.exp) / Math.sqrt(a.vari) : 0;
  const pNeed = a.vari ? chi2(z * z, 1) : 1;
  const pOrder = a.spread ? chi2(23 / 24 * a.dev.reduce((s, d) => s + d * d, 0) / a.spread, 23) : 1;
  const p = Math.min(1, 2 * Math.min(pNeed, pOrder));
  return { z, pNeed, pOrder, p, verdict: a.games < MIN_GAMES ? 'few' : p < .001 ? 'unfair' : p < .05 ? 'odd' : 'fair' };
}
