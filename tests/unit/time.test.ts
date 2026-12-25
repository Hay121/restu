import { expect, it } from "vitest";
import { addHours, formatAge, formatClock, formatDate, formatDuration, formatIsoDate, formatMoment, formatRoughly, formatSheetTime, formatSpan, formatStamp, formatWib, hoursSince, startOfDate, startOfDay } from "@/lib/time";

it("menampilkan waktu UTC sebagai WIB", () => {
  expect(formatWib(new Date("2026-12-24T04:20:00Z"))).toBe("24 Des 2026, 11.20 WIB");
});

it("berpindah tanggal mengikuti WIB, bukan UTC", () => {
  expect(formatWib(new Date("2026-12-31T17:05:00Z"))).toBe("1 Jan 2027, 00.05 WIB");
});

it("menulis jam saja untuk gelembung chat", () => {
  expect(formatClock(new Date("2026-12-24T17:05:00Z"))).toBe("00.05");
});

it.each([
  [0, "kurang dari 0,1 detik"],
  [99, "kurang dari 0,1 detik"],
  [100, "0,1 detik"],
  [1_250, "1,3 detik"],
  [75_000, "75,0 detik"],
])("menulis lama %i ms sebagai %s", (ms, text) => {
  expect(formatDuration(ms)).toBe(text);
});

// Run yang menunggu restu bisa berumur berjam-jam, dan tidak ada yang membaca 7.500,0 detik.
it.each([
  [4_000, "4,0 detik"],
  [59_999, "60,0 detik"],
  [60_000, "1 menit"],
  [150_000, "2 menit"],
  [7_200_000, "2 jam"],
  [7_500_000, "2 jam 5 menit"],
])("menulis lama run %i ms sebagai %s", (ms, text) => {
  expect(formatSpan(ms)).toBe(text);
});

it.each([
  [0, "0 detik"],
  [40_400, "40 detik"],
  [95_000, "2 menit"],
  [17 * 60_000, "17 menit"],
  [86 * 60_000, "1,4 jam"],
  [120 * 60_000, "2 jam"],
])("lamanya secara kasar cukup satu satuan: %d ms menjadi %s", (ms, text) => {
  expect(formatRoughly(ms)).toBe(text);
});

it("menghitung umur dalam jam penuh", () => {
  const now = new Date("2026-12-24T12:00:00Z");
  expect(hoursSince(addHours(now, -26), now)).toBe(26);
  expect(hoursSince(new Date("2026-12-24T10:01:00Z"), now)).toBe(1);
});

it.each([
  [0, "baru saja"],
  [1, "1 jam lalu"],
  [49, "49 jam lalu"],
  [72, "3 hari lalu"],
  [264, "11 hari lalu"],
])("menulis umur %i jam sebagai %s", (hours, text) => {
  const now = new Date("2026-12-24T12:00:00Z");
  expect(formatAge(addHours(now, -hours), now)).toBe(text);
});

it.each([
  ["2026-12-25T16:59:59.999Z", "2026-12-24T17:00:00.000Z"],
  ["2026-12-25T17:00:00.000Z", "2026-12-25T17:00:00.000Z"],
  ["2026-12-31T18:30:00.000Z", "2026-12-31T17:00:00.000Z"],
])("hari dimulai tengah malam WIB: %s", (now, start) => {
  expect(startOfDay(new Date(now)).toISOString()).toBe(start);
});

it("menulis tanggal menurut WIB", () => {
  expect(formatDate(new Date("2027-01-04T17:05:00Z"))).toBe("5 Jan 2027");
});

it("menulis jam untuk hari ini, dan tanggal untuk yang lebih lama", () => {
  const now = new Date("2026-06-10T03:00:00Z"); // 10.00 WIB
  expect(formatMoment(new Date("2026-06-09T17:30:00Z"), now)).toBe("00.30");
  expect(formatMoment(new Date("2026-06-09T16:30:00Z"), now)).toBe("9 Jun");
});

it("menulis tanggal dan jam yang ringkas, serta bentuk yang dikenali lembar hitung", () => {
  const time = new Date("2026-12-23T17:05:09Z");
  expect(formatStamp(time)).toBe("24 Des 00.05");
  expect(formatSheetTime(time)).toBe("2026-12-24 00:05:09");
  expect(formatIsoDate(time)).toBe("2026-12-24");
});

it.each([
  ["2026-12-25", "2026-12-24T17:00:00.000Z"],
  ["2027-01-01", "2026-12-31T17:00:00.000Z"],
])("tanggal %s dimulai tengah malam WIB", (date, start) => {
  expect(startOfDate(date).toISOString()).toBe(start);
});
