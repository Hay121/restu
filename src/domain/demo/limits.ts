import { env } from "../../lib/env.ts";
import { returnSlot, takeSlot } from "../../lib/ratelimit.ts";
import { BusinessError } from "../errors.ts";
import { JUDGE_STORE_ID } from "./judge.ts";

const MINUTE_SECONDS = 60;
const HOUR_SECONDS = 3_600;
const DAY_SECONDS = 86_400;
const RESETS_PER_HOUR = 10;
const UPLOADS_PER_DAY = 10;
const UPLOADS_PER_IP_PER_DAY = 50;
const JUDGE_FACTOR = 10;
const NEXT_DAY = "Coba lagi sesudah pukul 07.00 WIB."; // Tengah malam UTC.
const DAILY_REASON = `supaya jatah AI gratisnya cukup untuk semua pengunjung. ${NEXT_DAY}`;

type Visitor = { tenantId: string; visitorId: string };

// Toko juri dipakai beberapa orang sekaligus, jadi jatahnya sepuluh kali toko biasa.
const factorOf = (tenantId: string) => (tenantId === JUDGE_STORE_ID ? JUDGE_FACTOR : 1);

export const takeMessageSlot = (visitor: Visitor) => takeAiSlot(visitor, "pesan", env().SIM_MESSAGES_PER_MINUTE);

// Untuk tombol yang membuat agen bekerja lagi. Memakan jatah AI sebanyak satu pesan baru.
export async function requireMessageSlot(visitor: Visitor) {
  const tooMany = await takeMessageSlot(visitor);
  if (tooMany) throw new BusinessError("RATE_LIMITED", tooMany);
}

export const takeMissionSlot = (visitor: Visitor) => takeAiSlot(visitor, "misi", env().MISSIONS_PER_MINUTE);

// Uji Batas tidak memakai AI, jadi jatahnya terpisah. Yang dijaga basis datanya, karena tiap uji membuat satu toko sementara.
export async function takeBoundarySlot({ tenantId, visitorId }: Visitor): Promise<string | null> {
  const perMinute = env().BOUNDARY_RUNS_PER_MINUTE * factorOf(tenantId);
  const perHour = env().BOUNDARY_RUNS_PER_IP_PER_HOUR;
  const now = new Date();
  if (!(await takeSlot({ scope: `uji-batas:${tenantId}`, limit: perMinute, windowSeconds: MINUTE_SECONDS, now }))) {
    return `Paling banyak ${perMinute} uji per menit. Tunggu sebentar, lalu jalankan lagi.`;
  }
  if (tenantId === JUDGE_STORE_ID) return null;
  if (!(await takeSlot({ scope: `uji-batas-ip:${visitorId}`, limit: perHour, windowSeconds: HOUR_SECONDS, now }))) {
    return `Jaringan internetmu sudah mencapai batas ${perHour} uji per jam. Coba lagi satu jam lagi.`;
  }
  return null;
}

// Mengambil jatah satu pekerjaan yang memakai AI. Hasilnya alasan penolakan, atau null bila boleh. Batas hariannya menjaga
// jatah AI gratis, yang jumlahnya dipakai bersama oleh semua pengunjung, jadi pesan dan misi dihitung bersama. Karena
// pengunjung bisa membuat beberapa toko, alamat IP-nya ikut dibatasi. Juri tidak, karena mereka sering berada di satu
// jaringan kampus.
async function takeAiSlot({ tenantId, visitorId }: Visitor, kind: "pesan" | "misi", limit: number): Promise<string | null> {
  const perMinute = limit * factorOf(tenantId);
  const perDay = env().SIM_MESSAGES_PER_DAY * factorOf(tenantId);
  const perIp = env().SIM_MESSAGES_PER_IP_PER_DAY;
  const now = new Date();
  if (!(await takeSlot({ scope: `${kind}:${tenantId}`, limit: perMinute, windowSeconds: MINUTE_SECONDS, now }))) {
    return `Paling banyak ${perMinute} ${kind} per menit. Tunggu sebentar, lalu kirim lagi.`;
  }
  const storeDay = { scope: `pesan-harian:${tenantId}`, windowSeconds: DAY_SECONDS, now };
  if (!(await takeSlot({ ...storeDay, limit: perDay }))) {
    return `Toko demo ini sudah mencapai batas ${perDay} pesan dan misi sehari, ${DAILY_REASON}`;
  }
  if (tenantId === JUDGE_STORE_ID) return null;
  if (!(await takeSlot({ scope: `pesan-ip:${visitorId}`, limit: perIp, windowSeconds: DAY_SECONDS, now }))) {
    await returnSlot(storeDay); // Tidak jadi dikerjakan, jadi jatah tokonya kembali.
    return `Jaringan internetmu sudah mencapai batas ${perIp} pesan dan misi sehari, ${DAILY_REASON}`;
  }
  return null;
}

// Semua tombol pemilik di satu toko. Angkanya jauh di atas pemakaian orang: yang ditahan skrip yang menulis tanpa henti.
export async function takeOwnerSlot(tenantId: string, now = new Date()): Promise<string | null> {
  const limit = env().OWNER_ACTIONS_PER_HOUR * factorOf(tenantId);
  if (await takeSlot({ scope: `tombol:${tenantId}`, limit, windowSeconds: HOUR_SECONDS, now })) return null;
  return `Tombol di toko ini sudah ditekan ${limit} kali dalam satu jam. Coba lagi di awal jam berikutnya. Jeda dan Ambil alih tetap bisa.`;
}

// Mengembalikan toko ke awal sama beratnya dengan membuat toko baru. Hasilnya alasan penolakan, atau null bila boleh.
export async function takeResetSlot(tenantId: string): Promise<string | null> {
  const limit = RESETS_PER_HOUR * factorOf(tenantId);
  if (await takeSlot({ scope: `reset:${tenantId}`, limit, windowSeconds: HOUR_SECONDS, now: new Date() })) return null;
  return `Toko ini sudah dikembalikan ke awal ${limit} kali dalam satu jam. Coba lagi di awal jam berikutnya.`;
}

// Berkasnya disimpan di basis data yang ruangnya terbatas dan dipakai bersama, jadi jatahnya harian, dan alamat IP-nya ikut
// dibatasi seperti pesan. Hasilnya alasan penolakan, atau null bila boleh.
export async function takeUploadSlot({ tenantId, visitorId }: Visitor): Promise<string | null> {
  const limit = UPLOADS_PER_DAY * factorOf(tenantId);
  const now = new Date();
  const storeDay = { scope: `unggah:${tenantId}`, windowSeconds: DAY_SECONDS, now };
  if (!(await takeSlot({ ...storeDay, limit }))) return `Toko ini sudah mengunggah ${limit} berkas hari ini. ${NEXT_DAY}`;
  if (tenantId === JUDGE_STORE_ID) return null;
  if (!(await takeSlot({ scope: `unggah-ip:${visitorId}`, limit: UPLOADS_PER_IP_PER_DAY, windowSeconds: DAY_SECONDS, now }))) {
    await returnSlot(storeDay); // Tidak jadi disimpan, jadi jatah tokonya kembali.
    return `Jaringan internetmu sudah mencapai batas ${UPLOADS_PER_IP_PER_DAY} berkas sehari. ${NEXT_DAY}`;
  }
  return null;
}
