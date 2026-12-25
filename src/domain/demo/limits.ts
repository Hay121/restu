import { env } from "../../lib/env.ts";
import { returnSlot, takeSlot } from "../../lib/ratelimit.ts";
import { BusinessError } from "../errors.ts";

const MINUTE_SECONDS = 60;
const HOUR_SECONDS = 3_600;
const DAY_SECONDS = 86_400;
const RESETS_PER_HOUR = 10;
const DAILY_REASON = "supaya jatah AI gratisnya cukup untuk semua pengunjung. Coba lagi sesudah pukul 07.00 WIB."; // Tengah malam UTC.

type Visitor = { tenantId: string; visitorId: string };

export const takeMessageSlot = (visitor: Visitor) => takeAiSlot(visitor, "pesan", env().SIM_MESSAGES_PER_MINUTE);

// Untuk tombol yang membuat agen bekerja lagi. Memakan jatah AI sebanyak satu pesan baru.
export async function requireMessageSlot(visitor: Visitor) {
  const tooMany = await takeMessageSlot(visitor);
  if (tooMany) throw new BusinessError("RATE_LIMITED", tooMany);
}

export const takeMissionSlot = (visitor: Visitor) => takeAiSlot(visitor, "misi", env().MISSIONS_PER_MINUTE);

// Mengambil jatah satu pekerjaan yang memakai AI. Hasilnya alasan penolakan, atau null bila boleh. Batas hariannya menjaga
// jatah AI gratis, yang jumlahnya dipakai bersama oleh semua pengunjung, jadi pesan dan misi dihitung bersama. Karena
// pengunjung bisa membuat beberapa toko, alamat IP-nya ikut dibatasi.
async function takeAiSlot({ tenantId, visitorId }: Visitor, kind: "pesan" | "misi", perMinute: number): Promise<string | null> {
  const { SIM_MESSAGES_PER_DAY: perDay, SIM_MESSAGES_PER_IP_PER_DAY: perIp } = env();
  const now = new Date();
  if (!(await takeSlot({ scope: `${kind}:${tenantId}`, limit: perMinute, windowSeconds: MINUTE_SECONDS, now }))) {
    return `Paling banyak ${perMinute} ${kind} per menit. Tunggu sebentar, lalu kirim lagi.`;
  }
  const storeDay = { scope: `pesan-harian:${tenantId}`, windowSeconds: DAY_SECONDS, now };
  if (!(await takeSlot({ ...storeDay, limit: perDay }))) {
    return `Toko demo ini sudah mencapai batas ${perDay} pesan dan misi sehari, ${DAILY_REASON}`;
  }
  if (!(await takeSlot({ scope: `pesan-ip:${visitorId}`, limit: perIp, windowSeconds: DAY_SECONDS, now }))) {
    await returnSlot(storeDay); // Tidak jadi dikerjakan, jadi jatah tokonya kembali.
    return `Jaringan internetmu sudah mencapai batas ${perIp} pesan dan misi sehari, ${DAILY_REASON}`;
  }
  return null;
}

// Mengembalikan toko ke awal sama beratnya dengan membuat toko baru. Hasilnya alasan penolakan, atau null bila boleh.
export async function takeResetSlot(tenantId: string): Promise<string | null> {
  if (await takeSlot({ scope: `reset:${tenantId}`, limit: RESETS_PER_HOUR, windowSeconds: HOUR_SECONDS, now: new Date() })) return null;
  return `Toko ini sudah dikembalikan ke awal ${RESETS_PER_HOUR} kali dalam satu jam. Coba lagi di awal jam berikutnya.`;
}
