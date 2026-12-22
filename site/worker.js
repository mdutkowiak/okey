// Liczy w tle, żeby strona nie zamarzała. Jeden worker = jedna pamięć podręczna.
let ex, busyInit;
async function boot(log2) {
  const r = await fetch('okey.wasm');
  if (!r.ok) throw new Error('okey.wasm: ' + r.status);
  const { instance } = await WebAssembly.instantiate(await r.arrayBuffer(), {});
  if (!instance.exports.init(log2)) throw new Error('Za mało pamięci');
  ex = instance.exports;
}
const bits = m => { let n = 0; for (; m; m &= m - 1) n++; return n; };
function run(deck, hand, pts, drawable) {
  const n = ex.analyze(deck, hand, pts / 10, drawable), p = ex.results();
  const v = new DataView(ex.memory.buffer, p, n * 36), a = [];
  for (let i = 0; i < n; i++) {
    const u = j => v.getUint32(i * 36 + j * 4, true), f = j => v.getFloat32(i * 36 + j * 4, true);
    const play = u(0) === 1;
    a.push({ play, cards: play ? [u(1), u(2), u(3)] : [u(1)], gain: u(4) * 10, u: f(5), p3: f(6), p4: f(7), avg: f(8) + pts });
  }
  // przy remisie: zagranie przed wyrzuceniem, potem niższa karta
  return a.sort((x, y) => Math.abs(x.u - y.u) > 2e-5 ? y.u - x.u : (y.play - x.play) || (x.cards[0] & 7) - (y.cards[0] & 7));
}
onmessage = async ({ data: q }) => {
  try {
    await (busyInit ||= boot(q.log2));
    ex.setWeights(...q.weights);
    for (const total of q.totals) {
      const all = bits(q.deck) + bits(q.hand);
      const deck = ex.trim(q.deck, q.hand, total);
      const moves = run(deck, q.hand, q.pts, q.deck ? 1 : 0);
      const msg = { id: q.id, total, skipped: bits(q.deck) - bits(deck), exact: all <= total, moves, next: null };
      postMessage(msg);
      const best = moves[0];
      if (best && !best.play) {
        const hand = q.hand & ~(1 << best.cards[0]), next = [];
        for (let x = 0; x < 24; x++) if (q.deck >> x & 1) {
          const m = run(deck & ~(1 << x), hand | 1 << x, q.pts, q.deck & ~(1 << x) ? 1 : 0)[0];
          if (m) next.push({ card: x, move: m });
        }
        postMessage({ ...msg, next });
      }
      if (all <= total) break;
    }
    postMessage({ id: q.id, done: true });
  } catch (e) { postMessage({ id: q.id, error: String(e.message || e) }); }
};
