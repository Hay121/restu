const HIDDEN = "(disamarkan)"; // Untuk kolom, yang namanya sudah menyebut isinya. Di dalam kalimat, yang disamarkan disebut.
const HIDDEN_ADDRESS = "(alamat disamarkan)";
const HIDDEN_NUMBER = "(nomor disamarkan)";
const HIDDEN_KEYS = ["recipient", "street", "phone"];
const SECRET_KEYS = ["street", "phone"];
// Yang diketik di chat belum tentu tersimpan sebagai data pelanggan, jadi dikenali dari bentuknya: nomor ponsel, dan
// alamat sampai nomor rumahnya. "jalan" juga bisa berarti berangkat, jadi baru dianggap alamat bila ada "no"-nya.
const PHONE = /(?<![\w-])(?:\+?62[ -]?|0)8(?:[ .-]?\d){8,11}/g;
const STREET = /\b(?:(?:jln?|gg)\b[^,;\n"]{0,40}?|(?:jalan|gang)\b[^,;\n"]{0,40}?\bno(?:mor)?\b)\.?\s*\d+[a-z]?\b/gi;
const MIN_SECRET_LENGTH = 5; // Isian seperti "-" ada di mana-mana. Menghapusnya merusak kalimat dan tidak melindungi apa pun.
// Dibaca kode, bukan manusia. Alamat yang kebetulan berbunyi "completed" tidak boleh mengubahnya.
const MACHINE_KEYS = ["id", "status", "state", "kind", "startedAt", "finishedAt"];

// Nomor telepon dan alamat tidak tampil di Jejak (PRD §6.9), baik di kolomnya sendiri maupun di dalam kalimat.
// secrets adalah isi yang harus dihilangkan dari kalimat, misalnya nama jalan pelanggan.
export function maskPrivate<T>(value: T, secrets: string[]): T {
  const maskText = (text: string) =>
    secrets
      .reduce((rest, secret) => rest.replaceAll(secret, /\p{L}/u.test(secret) ? HIDDEN_ADDRESS : HIDDEN_NUMBER), text)
      .replace(PHONE, HIDDEN_NUMBER)
      .replace(STREET, HIDDEN_ADDRESS);
  const mask = (inner: unknown): unknown => {
    if (typeof inner === "string") return maskText(inner);
    if (Array.isArray(inner)) return inner.map(mask);
    if (typeof inner !== "object" || inner === null) return inner;
    return Object.fromEntries(Object.entries(inner).map(([key, child]) => [key, maskField(key, child)]));
  };
  const maskField = (key: string, child: unknown) => {
    if (HIDDEN_KEYS.includes(key) && child) return HIDDEN;
    return MACHINE_KEYS.includes(key) ? child : mask(child);
  };
  return mask(value) as T;
}

export function collectSecrets(value: unknown): string[] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) =>
    SECRET_KEYS.includes(key) && typeof child === "string" && child.length >= MIN_SECRET_LENGTH ? [child] : collectSecrets(child),
  );
}
