// Regras de horário de funcionamento (suporta virada de meia-noite, ex.: 18:00 → 02:00).
const DAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };

// Dia da semana e minutos no fuso da loja (a Vercel roda em UTC)
const TZ = process.env.APP_TZ || 'America/Sao_Paulo';
const fmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
function localNow(now) {
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  return { day: WD[p.weekday], mins: Number(p.hour) * 60 + Number(p.minute) };
}

function isOpenNow(hours, paused, now = new Date()) {
  if (paused) return false;
  const { day, mins } = localNow(now);

  const today = hours?.[day];
  if (today?.open) {
    const f = toMin(today.from), t = toMin(today.to);
    if (f === t) return true; // 24 horas
    if (t > f ? mins >= f && mins < t : mins >= f) return true;
  }
  const yesterday = hours?.[(day + 6) % 7];
  if (yesterday?.open) {
    const f = toMin(yesterday.from), t = toMin(yesterday.to);
    if (t <= f && mins < t) return true; // turno que passou da meia-noite
  }
  return false;
}

// Texto curto para exibir: "Aberto até 23:30" / "Abre hoje às 18:00" / "Abre sexta às 18:00"
function nextOpeningText(hours, paused, now = new Date()) {
  if (paused) return 'Fechado no momento';
  const { day, mins } = localNow(now);

  if (isOpenNow(hours, paused, now)) {
    const h0 = hours?.[day];
    if (h0?.open && h0.from === h0.to) return 'Aberto 24 horas';
    const y = hours?.[(day + 6) % 7];
    if (y?.open && toMin(y.to) <= toMin(y.from) && mins < toMin(y.to)) return `Aberto até ${y.to}`;
    return `Aberto até ${hours[day].to}`;
  }
  for (let i = 0; i < 7; i++) {
    const d = (day + i) % 7;
    const h = hours?.[d];
    if (!h?.open) continue;
    if (i === 0 && toMin(h.from) <= mins) continue;
    const when = i === 0 ? 'hoje' : i === 1 ? 'amanhã' : DAYS[d];
    return `Abre ${when} às ${h.from}`;
  }
  return 'Fechado';
}

// Minutos até fechar (null se fechado). Usado no selo "Fecha em 25 min".
function minutesUntilClose(hours, paused, now = new Date()) {
  if (paused || !isOpenNow(hours, paused, now)) return null;
  const { day, mins } = localNow(now);
  const y = hours?.[(day + 6) % 7];
  if (y?.open && toMin(y.to) <= toMin(y.from) && mins < toMin(y.to)) return toMin(y.to) - mins;
  const h = hours[day];
  const f = toMin(h.from), t = toMin(h.to);
  if (f === t) return null; // 24 horas
  return t > f ? t - mins : 24 * 60 - mins + t;
}

// Abre de madrugada: algum dia passa da meia-noite (ex.: 18:00 → 02:00)
function opensLate(hours) {
  return Object.values(hours || {}).some((h) => h?.open && (h.from === h.to || (toMin(h.to) < toMin(h.from) && toMin(h.to) > 0)));
}

module.exports = { isOpenNow, nextOpeningText, minutesUntilClose, opensLate, DAYS };
