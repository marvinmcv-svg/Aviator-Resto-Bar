/* Deterministic time / hours / money helpers shared by the site (window.AVIATOR_CORE) and api/_tools.js. */
(function (root) {
  "use strict";
  const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

  /** Local wall-clock parts in the restaurant's timezone. */
  function localParts(tz, date) {
    const d = date || new Date();
    const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
    const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
    const wd = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[p.weekday];
    const hh = +p.hour % 24, mm = +p.minute;
    return { day: wd, minutes: hh * 60 + mm, hhmm: `${String(hh).padStart(2, "0")}:${p.minute}`, date: `${p.year}-${p.month}-${p.day}` };
  }
  const toMin = (s) => { if (!s) return null; const [h, m] = s.split(":").map(Number); return h * 60 + m; };

  /** status: open | closing | opens | closed | unknown */
  function branchStatus(b, tz, date) {
    if (!b.open || !b.close) return { state: "unknown", label: "Horario por confirmar" };
    const { minutes } = localParts(tz, date);
    const o = toMin(b.open), c = toMin(b.close) === 0 ? 1440 : toMin(b.close);
    const isOpen = c > o ? minutes >= o && minutes < c : minutes >= o || minutes < c;
    if (isOpen) {
      const left = (c - minutes + 1440) % 1440;
      return left <= 45 ? { state: "closing", label: `Cierra a las ${fmtClose(b.close)}` } : { state: "open", label: "Abierto" };
    }
    if (minutes < o) return { state: "opens", label: `Abre hoy a las ${b.open}` };
    return { state: "closed", label: `Vuelve mañana desde las ${b.open}` };
  }
  const fmtClose = (s) => (s === "24:00" || s === "00:00" ? "medianoche" : s);

  function isOpenAt(b, minutes) {
    if (!b.open || !b.close) return null;
    const o = toMin(b.open), c = toMin(b.close) === 0 ? 1440 : toMin(b.close);
    return c > o ? minutes >= o && minutes < c : minutes >= o || minutes < c;
  }

  function promoActive(p, tz, date) {
    const { day, minutes } = localParts(tz, date);
    return p.days.includes(day) && minutes >= toMin(p.from) && minutes < toMin(p.to);
  }
  function promoStatus(p, tz, date) {
    const { day, minutes } = localParts(tz, date);
    const today = p.days.includes(day);
    if (today && minutes >= toMin(p.from) && minutes < toMin(p.to)) return { state: "on", label: `¡En vuelo! Hoy hasta las ${p.to}` };
    if (today && minutes < toMin(p.from)) return { state: "later", label: `Hoy desde las ${p.from}` };
    let k = 1; while (k < 8 && !p.days.includes((day + k) % 7)) k++;
    const nd = (day + k) % 7;
    return { state: "off", label: k === 1 ? `Vuelve mañana a las ${p.from}` : `Vuelve el ${DAYS[nd]} a las ${p.from}` };
  }

  const money = (n, cur) => `${cur || "Bs"} ${Number(n).toLocaleString("es-BO", { maximumFractionDigits: 2 })}`;

  const CORE = { DAYS, localParts, toMin, branchStatus, isOpenAt, promoActive, promoStatus, money, fmtClose };
  if (typeof module === "object" && module.exports) module.exports = CORE;
  else root.AVIATOR_CORE = CORE;
})(typeof window !== "undefined" ? window : globalThis);
