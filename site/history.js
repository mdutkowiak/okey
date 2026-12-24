// Zapis zakończonych partii: zawsze w tej przeglądarce, a jeśli gracz się zgadza, także we wspólnych statystykach.
const Games = {
  KEY: 'okey-games', MAX: 2000,
  all() { try { return JSON.parse(localStorage[this.KEY] || '[]'); } catch { return []; } },
  put(a) { try { localStorage[this.KEY] = JSON.stringify(a.slice(-this.MAX)); return true; } catch { return false; } },
  get share() { try { return localStorage['okey-share'] !== '0'; } catch { return true; } },
  set share(v) { try { localStorage['okey-share'] = v ? '1' : '0'; } catch {} },
  id() { const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; const h = [...b].map(x => x.toString(16).padStart(2, '0')).join(''); return h.replace(/(.{8})(.{4})(.{4})(.{4})(.*)/, '$1-$2-$3-$4-$5'); },
  save(g) {
    const a = this.all().filter(x => x.id !== g.id);
    a.push({ ...g, at: Date.now(), wait: this.share }); this.put(a); this.sync();
  },
  /* wysyła to, co czeka (np. po braku internetu) */
  async sync() {
    for (const g of this.all().filter(x => x.wait).slice(-100)) {
      let r; try { r = await fetch('api/games', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: g.id, pts: g.pts, est: g.est, rounds: g.rounds }) }); } catch { return; }
      if (r.status === 429 || r.status >= 500 || r.status === 404) return;
      this.put(this.all().map(x => x.id === g.id && x.at === g.at ? { ...x, wait: false, sent: r.ok } : x));
    }
  },
  async remove(g) {
    if (g.sent) { const r = await fetch('api/games/' + g.id, { method: 'DELETE' }); if (!r.ok) throw new Error(); }
    this.put(this.all().filter(x => x.id !== g.id));
  }
};
