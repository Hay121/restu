// Waktu disimpan dalam UTC dan ditampilkan dalam WIB.

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

const wib = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

const clock = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

export function formatWib(date: Date): string {
  return `${wib.format(date)} WIB`;
}

const seconds = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Lamanya satu langkah atau satu run, misalnya 1,2 detik.
export function formatDuration(ms: number): string {
  return ms < 100 ? "kurang dari 0,1 detik" : `${seconds.format(ms / 1_000)} detik`;
}

// Jam dan menit saja, misalnya 14.02.
export const formatClock = (date: Date) => clock.format(date);

export function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * HOUR_MS);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * MINUTE_MS);
}

// Awal hari ini menurut WIB, yang selalu tujuh jam di depan UTC.
export function startOfDay(now: Date): Date {
  const offsetMs = 7 * HOUR_MS, dayMs = 24 * HOUR_MS;
  return new Date(Math.floor((now.getTime() + offsetMs) / dayMs) * dayMs - offsetMs);
}

export function hoursSince(date: Date, now: Date): number {
  return Math.floor((now.getTime() - date.getTime()) / HOUR_MS);
}

// Sampai tiga hari ditulis dalam jam, karena umur tagihan dihitung dalam jam.
export function formatAge(date: Date, now: Date): string {
  const hours = hoursSince(date, now);
  if (hours < 1) return "baru saja";
  return hours < 72 ? `${hours} jam lalu` : `${Math.floor(hours / 24)} hari lalu`;
}
