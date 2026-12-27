/** Minutos que la zona horaria está adelantada respecto a UTC en ese instante. */
const offsetMinutes = (date: Date, timeZone: string): number => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(date).map((p) => [p.type, Number(p.value)]),
  );
  const asUtc = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60_000);
};

const midnight = (year: number, month: number, day: number, timeZone: string): Date => {
  const guess = Date.UTC(year, month, day);
  const first = guess - offsetMinutes(new Date(guess), timeZone) * 60_000;
  // Segundo ajuste por si entre ambos instantes hay un cambio de horario.
  return new Date(guess - offsetMinutes(new Date(first), timeZone) * 60_000);
};

/** «Hoy» en la zona horaria de la empresa, como intervalo [from, to). */
export const todayIn = (timeZone: string, now = new Date()): { from: string; to: string } => {
  const local = new Date(now.getTime() + offsetMinutes(now, timeZone) * 60_000);
  const [y, m, d] = [local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()];
  return { from: midnight(y, m, d, timeZone).toISOString(), to: midnight(y, m, d + 1, timeZone).toISOString() };
};
