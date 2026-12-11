// Regras de horário de funcionamento (suporta virada de meia-noite, ex.: 18:00 → 02:00).
const DAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };

function isOpenNow(hours, paused, now = new Date()) {
  if (paused) return false;
  const day = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();

  const today = hours?.[day];
  if (today?.open) {
    const f = toMin(today.from), t = toMin(today.to);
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
  const day = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();

  if (isOpenNow(hours, paused, now)) {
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

module.exports = { isOpenNow, nextOpeningText, DAYS };
