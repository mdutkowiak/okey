// node test/server.mjs http://localhost:8080 [ile partii] – sprawdza API (tylko na pustej, testowej bazie!)
import assert from 'node:assert'; import { randomUUID } from 'node:crypto'; import { play } from './stats.mjs'; import { tag } from '../site/stats.mjs';
const U = process.argv[2], n = +process.argv[3] || 60;
const post = (b, h = {}) => fetch(U + '/api/games', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Real-IP': '10.0.0.' + (Math.random() * 250 | 0), ...h }, body: typeof b === 'string' ? b : JSON.stringify(b) }).then(r => r.status);
const g = { id: randomUUID(), ...play() }, get = () => fetch(U + '/api/stats').then(r => r.json());
const s0 = (await get()).games;
assert.equal(await post(g), 201); assert.equal(await post(g), 201); assert.equal((await get()).games, s0 + 1);
assert.equal(await post({ ...g, pts: g.pts + 10 }), 422); assert.equal(await post({ ...g, id: 'x' }), 422); assert.equal(await post('{'), 400);
const cut = { id: randomUUID(), pts: 0, rounds: [{ d: [0, 9, 18, 3, 12], m: [0] }] };
for (const [e, c] of [[-5, 422], [9999, 422], ['x', 422], [null, 422], [200, 201]]) assert.equal(await post({ ...cut, est: e }), c);
assert.equal((await fetch(U + '/api/games/' + cut.id, { method: 'DELETE' })).status, 200); assert.equal(await post('null'), 422);
assert.equal(await post({ ...g, rounds: [{ d: [0, 0, 1, 2, 3], m: null }] }), 422); assert.equal(await post(g, { 'Sec-Fetch-Site': 'cross-site' }), 403);
assert.equal(await post('x'.repeat(9999)).catch(() => 400), 400);
assert.equal((await fetch(U + '/../server.mjs')).status, 404); assert.equal((await fetch(U + '/%2e%2e/server.mjs')).status, 404);
const rec = await (await fetch(U + '/api/games')).text(); assert(!rec.includes(g.id) && JSON.parse(rec).some(x => x.tag === tag(g.id) && x.pts === g.pts && Date.now() - x.at < 60000));
assert.equal((await fetch(U + '/api/games/' + g.id, { method: 'DELETE' })).status, 200); assert.equal((await get()).games, s0);
let last; for (let i = 0; i < 125; i++) last = await post('{', { 'X-Real-IP': '9.9.9.9' }); assert.equal(last, 429);
for (let i = 0; i < n; i++) assert.equal(await post({ id: randomUUID(), ...play() }), 201);
console.log('API ok', (await get()).games);
