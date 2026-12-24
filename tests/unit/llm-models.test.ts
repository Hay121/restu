import { expect, it } from "vitest";
import { quotaDay } from "@/agent/llm/models";

// Kuota harian Google berganti tengah malam waktu Pasifik, bukan tengah malam WIB atau UTC.
it.each([
  ["2026-12-24T07:59:59Z", "2026-12-23"],
  ["2026-12-24T08:00:00Z", "2026-12-24"], // 15.00 WIB
  ["2027-07-01T06:59:59Z", "2027-06-30"],
  ["2027-07-01T07:00:00Z", "2027-07-01"], // Waktu musim panas: 14.00 WIB
])("%s masuk jatah hari %s", (now, day) => {
  expect(quotaDay(new Date(now))).toEqual(new Date(`${day}T00:00:00Z`));
});
