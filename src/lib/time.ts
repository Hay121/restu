// Waktu disimpan dalam UTC dan ditampilkan dalam WIB.

const HOUR_MS = 3_600_000;

const wib = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

export function formatWib(date: Date): string {
  return `${wib.format(date)} WIB`;
}

export function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * HOUR_MS);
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
