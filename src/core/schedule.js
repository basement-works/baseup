'use strict';
// Perhitungan jadwal. Dipakai bersama oleh engine (Node) dan UI (browser) —
// file ini sengaja tanpa dependency agar bisa dimuat di kedua sisi.
//
// Bentuk schedule:
// { type: 'once'|'interval'|'daily'|'weekly'|'monthly',
//   startAt: ISO string (mulai berlaku / waktu backup pertama),
//   every: number, unit: 'minutes'|'hours'|'days'   (interval)
//   times: ['02:00', ...]                           (daily/weekly/monthly)
//   days: [0..6]  (0 = Minggu)                     (weekly)
//   dayOfMonth: 1..31 | 'last'                     (monthly) }

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BaseUpSchedule = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const UNIT_MS = { minutes: 60e3, hours: 3600e3, days: 86400e3 };
  const UNIT_LABEL = { minutes: 'menit', hours: 'jam', days: 'hari' };

  function parseTimes(times) {
    const list = (Array.isArray(times) && times.length ? times : ['00:00'])
      .map((t) => {
        const [h, m] = String(t).split(':').map((x) => parseInt(x, 10) || 0);
        return { h: Math.min(23, Math.max(0, h)), m: Math.min(59, Math.max(0, m)) };
      })
      .sort((a, b) => a.h * 60 + a.m - (b.h * 60 + b.m));
    return list;
  }

  function lastDayOfMonth(y, mo) {
    return new Date(y, mo + 1, 0).getDate();
  }

  function dayMatches(s, d) {
    if (s.type === 'daily') return true;
    if (s.type === 'weekly') {
      const days = Array.isArray(s.days) && s.days.length ? s.days : [1];
      return days.map(Number).includes(d.getDay());
    }
    if (s.type === 'monthly') {
      const last = lastDayOfMonth(d.getFullYear(), d.getMonth());
      const want = s.dayOfMonth === 'last' ? last : Math.min(parseInt(s.dayOfMonth, 10) || 1, last);
      return d.getDate() === want;
    }
    return false;
  }

  // Waktu jalan berikutnya yang > after (dan >= startAt). null jika tidak ada lagi.
  function nextRun(s, after) {
    if (!s || !s.type) return null;
    after = after ? new Date(after) : new Date();
    const start = s.startAt ? new Date(s.startAt) : null;
    const validStart = start && !isNaN(start) ? start : null;

    if (s.type === 'once') {
      if (!validStart) return null;
      return validStart > after ? validStart : null;
    }

    if (s.type === 'interval') {
      const period = Math.max(1, Number(s.every) || 1) * (UNIT_MS[s.unit] || UNIT_MS.hours);
      const base = validStart || after;
      if (base > after) return base;
      const n = Math.floor((after - base) / period) + 1;
      return new Date(base.getTime() + n * period);
    }

    const times = parseTimes(s.times);
    let from = after;
    if (validStart && validStart > from) from = new Date(validStart.getTime() - 1);
    const cursor = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    for (let i = 0; i < 800; i++) {
      if (dayMatches(s, cursor)) {
        for (const t of times) {
          const c = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), t.h, t.m, 0, 0);
          if (c > from) return c;
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return null;
  }

  function upcoming(s, count = 5, after) {
    const out = [];
    let t = after ? new Date(after) : new Date();
    for (let i = 0; i < count; i++) {
      const n = nextRun(s, t);
      if (!n) break;
      out.push(n);
      t = n;
    }
    return out;
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function describe(s) {
    if (!s || !s.type) return 'Belum dijadwalkan';
    const times = parseTimes(s.times).map((t) => `${pad(t.h)}:${pad(t.m)}`).join(', ');
    switch (s.type) {
      case 'once': {
        const d = new Date(s.startAt);
        return isNaN(d) ? 'Sekali' : `Sekali pada ${d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}`;
      }
      case 'interval':
        return `Setiap ${Math.max(1, Number(s.every) || 1)} ${UNIT_LABEL[s.unit] || 'jam'}`;
      case 'daily':
        return `Setiap hari pukul ${times}`;
      case 'weekly': {
        const days = (s.days && s.days.length ? s.days : [1]).map(Number).sort();
        const label = days.length === 7 ? 'setiap hari' : days.map((d) => DAY_NAMES[d]).join(', ');
        return `Mingguan (${label}) pukul ${times}`;
      }
      case 'monthly':
        return `Bulanan tanggal ${s.dayOfMonth === 'last' ? 'terakhir' : parseInt(s.dayOfMonth, 10) || 1} pukul ${times}`;
      default:
        return '-';
    }
  }

  // Sidik jari jadwal: jika berubah, engine menghitung ulang waktu berikutnya.
  function signature(s) {
    return JSON.stringify(s || {});
  }

  return { nextRun, upcoming, describe, signature, DAY_NAMES };
});
