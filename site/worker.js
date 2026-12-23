// Liczy w tle, żeby strona nie zamarzała.
// Początek partii ocenia sieć (od razu), a od EXACT kart w grze wszystko jest liczone dokładnie.
const EXACT = 15, nets = {};
let ex, boot, loaded, latest;
const pause = () => new Promise(r => setTimeout(r));
async function get(f) { const r = await fetch(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); }
async function start() {
  const { instance } = await WebAssembly.instantiate(await get('okey.wasm'), {});
  if (!instance.exports.init(22)) throw new Error('Za mało pamięci');
  ex = instance.exports;
}
async function useNet(goal) {
  if (loaded === goal) return;
  const b = await (nets[goal] ||= get(`model/${goal}.bin`));
  if (b.length !== ex.netSize()) throw new Error('Niezgodny plik modelu');
  new Uint8Array(ex.memory.buffer, ex.netBuffer(), b.length).set(b); loaded = goal;
}
function run(deck, hand, pts) {
  const exact = ex.live(deck, hand) <= EXACT;
  const n = ex.analyze(deck, hand, pts / 10, exact ? 1 : 0), v = new DataView(ex.memory.buffer, ex.results(), n * 36), moves = [];
  for (let i = 0; i < n; i++) {
    const u = j => v.getUint32(i * 36 + j * 4, true), f = j => v.getFloat32(i * 36 + j * 4, true), play = u(0) === 1;
    moves.push({ play, cards: play ? [u(1), u(2), u(3)] : [u(1)], gain: u(4) * 10, u: f(5), p3: f(6), p4: f(7), avg: f(8) + pts });
  }
  // przy remisie: zagranie przed wyrzuceniem, potem niższa karta
  moves.sort((x, y) => Math.abs(x.u - y.u) > 2e-5 ? y.u - x.u : (y.play - x.play) || (x.cards[0] & 7) - (y.cards[0] & 7));
  return { moves, exact };
}
onmessage = async ({ data: q }) => {
  latest = q.id;                       // nowsze pytanie przerywa liczenie szczegółów starego
  try {
    await (boot ||= start());
    await useNet(q.goal);
    if (latest !== q.id) return;
    ex.setWeights(...q.weights);
    const r = run(q.deck, q.hand, q.pts), best = r.moves[0];
    postMessage({ id: q.id, ...r });
    if (best && !best.play) {
      const hand = q.hand & ~(1 << best.cards[0]), next = [];
      for (let x = 0; x < 24; x++) if (q.deck >> x & 1) {
        await pause(); if (latest !== q.id) return;
        const m = run(q.deck & ~(1 << x), hand | 1 << x, q.pts);
        if (m.moves[0]) next.push({ card: x, move: m.moves[0], exact: m.exact });
      }
      postMessage({ id: q.id, next });
    } else postMessage({ id: q.id, next: [] });
  } catch (e) { boot = ex ? boot : null; postMessage({ id: q.id, error: String(e.message || e) }); }
};
