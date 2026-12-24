import { env } from "../../lib/env.ts";
import { returnSlot, takeSlot } from "../../lib/ratelimit.ts";

const MINUTE_SECONDS = 60;
const DAY_SECONDS = 86_400;
const DAILY_REASON = "supaya jatah AI gratisnya cukup untuk semua pengunjung. Coba lagi sesudah pukul 07.00 WIB."; // Tengah malam UTC.

// Mengambil jatah satu pesan. Hasilnya alasan penolakan, atau null bila boleh. Batas hariannya menjaga
// jatah AI gratis, yang jumlahnya dipakai bersama oleh semua pengunjung. Karena pengunjung bisa membuat
// beberapa toko, alamat IP-nya ikut dibatasi.
export async function takeMessageSlot({ tenantId, visitorId }: { tenantId: string; visitorId: string }): Promise<string | null> {
  const { SIM_MESSAGES_PER_MINUTE: perMinute, SIM_MESSAGES_PER_DAY: perDay, SIM_MESSAGES_PER_IP_PER_DAY: perIp } = env();
  const now = new Date();
  if (!(await takeSlot({ scope: `pesan:${tenantId}`, limit: perMinute, windowSeconds: MINUTE_SECONDS, now }))) {
    return `Paling banyak ${perMinute} pesan per menit. Tunggu sebentar, lalu kirim lagi.`;
  }
  const storeDay = { scope: `pesan-harian:${tenantId}`, windowSeconds: DAY_SECONDS, now };
  if (!(await takeSlot({ ...storeDay, limit: perDay }))) {
    return `Toko demo ini sudah mencapai batas ${perDay} pesan sehari, ${DAILY_REASON}`;
  }
  if (!(await takeSlot({ scope: `pesan-ip:${visitorId}`, limit: perIp, windowSeconds: DAY_SECONDS, now }))) {
    await returnSlot(storeDay); // Pesannya tidak jadi masuk, jadi jatah tokonya kembali.
    return `Jaringan internetmu sudah mencapai batas ${perIp} pesan sehari, ${DAILY_REASON}`;
  }
  return null;
}
