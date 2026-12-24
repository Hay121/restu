import { rootCertificates } from "node:tls";
import postgres from "postgres";
import { SUPABASE_ROOT_CA } from "./supabase-ca.ts";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

export function connect(url: string, maxConnections: number) {
  const isLocal = LOCAL_HOSTS.includes(new URL(url).hostname);
  return postgres(url, {
    max: maxConnections,
    // Sertifikat server diperiksa, supaya kata sandi tidak terkirim ke server palsu di jaringan umum.
    ssl: isLocal ? false : { ca: [...rootCertificates, SUPABASE_ROOT_CA] },
    connect_timeout: 10,
    onnotice: () => {},
    // Pooler Supabase mode transaksi memindahkan koneksi antartransaksi, jadi tidak ada
    // yang boleh disimpan di koneksi: prepared statement dan daftar tipe dimatikan.
    prepare: false,
    fetch_types: false,
  });
}
