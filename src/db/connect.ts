import postgres from "postgres";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

export function connect(url: string, maxConnections: number) {
  const isLocal = LOCAL_HOSTS.includes(new URL(url).hostname);
  return postgres(url, {
    max: maxConnections,
    ssl: isLocal ? false : "require",
    connect_timeout: 10,
    onnotice: () => {},
    // Pooler Supabase mode transaksi memindahkan koneksi antartransaksi, jadi tidak ada
    // yang boleh disimpan di koneksi: prepared statement dan daftar tipe dimatikan.
    prepare: false,
    fetch_types: false,
  });
}
