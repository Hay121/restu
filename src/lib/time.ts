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

// Lamanya run di konsol. Yang menunggu pemilik bisa berjam-jam, jadi mulai satu menit ditulis dalam menit dan jam.
export function formatSpan(ms: number): string {
  if (ms < MINUTE_MS) return formatDuration(ms);
  const hours = Math.floor(ms / HOUR_MS), minutes = Math.floor((ms % HOUR_MS) / MINUTE_MS);
  return [hours > 0 && `${hours} jam`, minutes > 0 && `${minutes} menit`].filter(Boolean).join(" ");
}

const oneDecimal = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

// Lamanya dalam satu satuan saja, untuk perkiraan dan nilai tengah: 40 detik, 17 menit, 1,4 jam.
export function formatRoughly(ms: number): string {
  if (ms < MINUTE_MS) return `${Math.round(ms / 1_000)} detik`;
  return ms < HOUR_MS ? `${Math.round(ms / MINUTE_MS)} menit` : `${oneDecimal.format(ms / HOUR_MS)} jam`;
}

// Jam dan menit saja, misalnya 14.02.
export const formatClock = (date: Date) => clock.format(date);

const day = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" });
const shortDay = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" });

// Tanggalnya saja, misalnya 5 Jan 2027.
export const formatDate = (date: Date) => day.format(date);

// Dengan nama harinya, misalnya Minggu, 27 Des 2026.
const longDay = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
export const formatLongDay = (date: Date) => longDay.format(date);

// Tanggal dan jam yang ringkas, misalnya 24 Des 09.12.
export const formatStamp = (date: Date) => `${shortDay.format(date)} ${formatClock(date)}`;

// Bentuk yang dikenali lembar hitung dan isian tanggal: 2026-12-24 09:12:05, atau tanggalnya saja.
const sheetTime = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Jakarta" });
export const formatSheetTime = (date: Date) => sheetTime.format(date);
export const formatIsoDate = (date: Date) => formatSheetTime(date).slice(0, 10);

// Untuk daftar yang rapat: jam bila terjadi hari ini, tanggal bila lebih lama.
export const formatMoment = (date: Date, now: Date) => (date >= startOfDay(now) ? formatClock(date) : shortDay.format(date));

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

// Awal sebuah tanggal menurut WIB. date: 2026-12-24.
export const startOfDate = (date: string) => new Date(`${date}T00:00:00+07:00`);

export function hoursSince(date: Date, now: Date): number {
  return Math.floor((now.getTime() - date.getTime()) / HOUR_MS);
}

// Sampai tiga hari ditulis dalam jam, karena umur tagihan dihitung dalam jam.
export function formatAge(date: Date, now: Date): string {
  const hours = hoursSince(date, now);
  if (hours < 1) return "baru saja";
  return hours < 72 ? `${hours} jam lalu` : `${Math.floor(hours / 24)} hari lalu`;
}
