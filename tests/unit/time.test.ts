import { expect, it } from "vitest";
import { addHours, formatAge, formatWib, hoursSince } from "@/lib/time";

it("menampilkan waktu UTC sebagai WIB", () => {
  expect(formatWib(new Date("2026-12-24T04:20:00Z"))).toBe("24 Des 2026, 11.20 WIB");
});

it("berpindah tanggal mengikuti WIB, bukan UTC", () => {
  expect(formatWib(new Date("2026-12-31T17:05:00Z"))).toBe("1 Jan 2027, 00.05 WIB");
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
