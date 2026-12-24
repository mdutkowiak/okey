// Terminy eventu Okey. Przy następnym evencie wystarczy zmienić te dwie daty (+01:00 to czas zimowy, +02:00 letni).
const EVENT = { drops: '2026-12-24T23:59:00+01:00', end: '2026-12-25T23:59:00+01:00' };

(() => {
  const box = document.querySelector('#event'), two = n => String(n).padStart(2, '0');
  const left = ms => { const s = Math.ceil(ms / 1000), d = Math.floor(s / 86400); return `${d ? d + ' d ' : ''}${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; };
  const row = (label, date) => {
    const p = document.createElement('p'), b = document.createElement('b');
    p.append(label + ' ', b); p.title = new Date(date).toLocaleString('pl-PL', { dateStyle: 'long', timeStyle: 'short' }); box.append(p);
    return { p, b, at: Date.parse(date) };
  };
  const end = row('Koniec eventu za', EVENT.end), drops = row('Koniec dropu kart za', EVENT.drops);
  function tick() {
    const now = Date.now();
    if (now >= end.at) { box.textContent = 'Event się zakończył'; return; }
    end.b.textContent = left(end.at - now);
    if (now >= drops.at) drops.p.textContent = 'Karty już nie wypadają'; else drops.b.textContent = left(drops.at - now);
    setTimeout(tick, 1000 - now % 1000 + 5);
  }
  tick();
})();
