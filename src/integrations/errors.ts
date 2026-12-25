// Kegagalan layanan luar, diterjemahkan ke tiga keadaan yang harus dibedakan pemanggilnya.
// unavailable: pasti belum dikerjakan, misalnya layanannya mati atau kuncinya salah. Boleh diulang, atau pindah ke simulasi.
// rejected: permintaannya dibaca lalu ditolak, jadi mengulangnya tidak menolong.
// uncertain: tidak ada jawaban, jadi bisa saja sudah dikerjakan. Uang keluar tidak pernah diulang dari keadaan ini.
export type FailureKind = "unavailable" | "rejected" | "uncertain";

export class ProviderError extends Error {
  readonly provider: string;
  readonly kind: FailureKind;
  readonly code: string;
  readonly aftermath: string | null; // Yang telanjur berubah sebelum layanannya gagal, dalam kalimat untuk agen.

  constructor(provider: string, kind: FailureKind, code: string, aftermath: string | null = null) {
    super(`${provider} ${kind}: ${code}`);
    this.provider = provider;
    this.kind = kind;
    this.code = code;
    this.aftermath = aftermath;
  }
}
