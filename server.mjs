// Serwer bez zależności: wysyła stronę i zbiera anonimowe wyniki partii (plik JSONL w DATA_DIR).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { replay, empty, add, tag } from './site/stats.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'site');
const DATA = process.env.DATA_DIR || './data', FILE = path.join(DATA, 'games.jsonl');
const PORT = +process.env.PORT || 8080, PER_HOUR = +process.env.GAMES_PER_HOUR || 120;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/* ---- pliki strony: wczytane raz do pamięci ---- */
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', wasm: 'application/wasm', woff2: 'font/woff2', bin: 'application/octet-stream', txt: 'text/plain; charset=utf-8' };
const files = new Map();
for (const e of fs.readdirSync(ROOT, { recursive: true, withFileTypes: true })) if (e.isFile()) {
  const full = path.join(e.parentPath, e.name), body = fs.readFileSync(full), ext = e.name.split('.').pop();
  files.set('/' + path.relative(ROOT, full).split(path.sep).join('/'), { body, zip: ext === 'woff2' ? null : gzipSync(body), type: TYPES[ext] || TYPES.bin, etag: `"${createHash('sha1').update(body).digest('base64url')}"` });
}
files.set('/', files.get('/index.html')); files.set('/historia', files.get('/historia.html'));

/* ---- partie ---- */
fs.mkdirSync(DATA, { recursive: true });
const games = new Map();
if (fs.existsSync(FILE)) for (const l of fs.readFileSync(FILE, 'utf8').split('\n')) if (l) {
  try { const g = JSON.parse(l); if (g.del) games.delete(g.id); else { const r = replay(g); if (r) games.set(g.id, { ...r, at: Date.parse(g.at) || 0 }); } } catch { console.error('Pomijam uszkodzony wiersz w games.jsonl'); }
}
let total = null, latest = null;
const changed = () => { total = latest = null; };
/* ostatnie partie wszystkich graczy: tylko skrót, czas i wynik */
const recent = () => latest ||= [...games].map(([id, r]) => ({ tag: tag(id), at: r.at, pts: r.pts })).sort((a, b) => b.at - a.at).slice(0, 300);
const stats = () => total ||= [...games.values()].reduce(add, empty());
function store(row) { fs.appendFileSync(FILE, JSON.stringify(row) + '\n'); }

const hits = new Map();
setInterval(() => hits.clear(), 3600e3).unref();
const ipOf = q => q.headers['x-real-ip'] || q.headers['x-forwarded-for']?.split(',').pop().trim() || q.socket.remoteAddress;
function allowed(q) { const ip = ipOf(q), n = (hits.get(ip) || 0) + 1; if (hits.size > 50000) hits.clear(); hits.set(ip, n); return n <= PER_HOUR; }

const HEAD = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
};
const json = (s, code, o) => { s.writeHead(code, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8' }); s.end(JSON.stringify(o)); };
function body(q) {
  return new Promise((ok, bad) => { let b = ''; q.setEncoding('utf8'); q.on('data', c => { b += c; if (b.length > 4096) { bad(new Error('big')); q.destroy(); } }); q.on('end', () => ok(b)); q.on('error', bad); });
}

async function api(q, s, url) {
  if (url === '/api/stats' && q.method === 'GET') return json(s, 200, stats());
  if (url === '/api/games' && q.method === 'GET') return json(s, 200, recent());
  const site = q.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') return json(s, 403, { error: 'Zapis tylko ze strony Okey.' });
  if (url === '/api/games' && q.method === 'POST') {
    if (!allowed(q)) return json(s, 429, { error: 'Za dużo partii w ciągu godziny.' });
    let g; try { g = JSON.parse(await body(q)); } catch { return json(s, 400, { error: 'Nieczytelny zapis partii.' }); }
    const r = g && ID.test(g.id) ? replay(g) : null;
    if (!r) return json(s, 422, { error: 'Zapis partii nie zgadza się z zasadami.' });
    const at = new Date();
    store({ id: g.id, at: at.toISOString(), pts: g.pts, ...(r.early && g.est !== undefined && { est: g.est }), rounds: g.rounds.map(({ d, m }) => ({ d, m })) });
    games.set(g.id, { ...r, at: +at }); changed();
    return json(s, 201, { ok: true });
  }
  if (url.startsWith('/api/games/') && q.method === 'DELETE') {
    const id = url.slice(11);
    if (!allowed(q)) return json(s, 429, { error: 'Za dużo zmian w ciągu godziny.' });
    if (games.delete(id)) { store({ id, del: true }); changed(); }
    return json(s, 200, { ok: true });
  }
  json(s, 404, { error: 'Nie ma takiego adresu.' });
}

const server = http.createServer((q, s) => {
  const url = q.url.split('?')[0];
  if (url.startsWith('/api/')) return void api(q, s, url).catch(e => { console.error(e); if (!s.headersSent) json(s, 500, { error: 'Błąd serwera.' }); });
  const f = files.get(url);
  if (!f || !['GET', 'HEAD'].includes(q.method)) { s.writeHead(f ? 405 : 404, { ...HEAD, 'Content-Type': 'text/plain; charset=utf-8' }); return s.end(f ? '' : 'Nie ma takiej strony.'); }
  if (q.headers['if-none-match'] === f.etag) { s.writeHead(304, { ...HEAD, ETag: f.etag }); return s.end(); }
  const zip = f.zip && /\bgzip\b/.test(q.headers['accept-encoding'] || ''), b = zip ? f.zip : f.body;
  s.writeHead(200, { ...HEAD, 'Content-Type': f.type, 'Content-Length': b.length, ETag: f.etag, Vary: 'Accept-Encoding', ...(zip && { 'Content-Encoding': 'gzip' }) });
  s.end(q.method === 'HEAD' ? undefined : b);
});
server.listen(PORT, () => console.log(`Okey działa na porcie ${PORT}, zapisanych partii: ${games.size}`));
for (const k of ['SIGTERM', 'SIGINT']) process.on(k, () => { server.close(() => process.exit(0)); server.closeIdleConnections(); setTimeout(() => process.exit(0), 2000).unref(); });
