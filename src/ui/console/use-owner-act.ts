"use client";

import { forgetDraft } from "@/ui/use-draft";
import { useRefresh } from "./use-refresh";

// Semua tombol pemilik di konsol, lewat rute yang sama dengan Panggung Demo. Aksi baru disebut selesai sesudah layarnya
// ikut berganti, jadi tombolnya tidak sempat ditekan dua kali. customerId: pelanggan mana pun di toko ini, karena
// rutenya menjawab dengan isi panggung pelanggan itu; di sini jawabannya tidak dipakai. draftKey: ketikan yang dikirim
// aksi itu, lihat useDraft.
export function useOwnerAct(customerId: string) {
  const refresh = useRefresh();
  return async (path: string, body: object = {}, draftKey?: string): Promise<string | null> => {
    try {
      const response = await fetch(`/api/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ customerId, ...body }),
      });
      const refusal: string | null = response.ok ? null : (await response.json()).error;
      // Sebelum layarnya dimuat ulang. Kalau itu gagal, yang sudah terkirim tidak boleh muncul lagi dan terkirim dua kali.
      if (refusal === null && draftKey) forgetDraft(draftKey);
      const refreshed = refresh(); // Juga saat ditolak: keadaannya mungkin sudah berubah di server.
      if (refusal === null) await refreshed;
      return refusal;
    } catch {
      return "Belum terkirim. Periksa sambunganmu, lalu coba lagi.";
    }
  };
}
