const FOR_MODEL = /\b[a-z]+(_[a-z]+)+\b|\btool\b/;

// Alasan dan galat sebuah alat juga dibaca model, jadi sebagian kalimatnya petunjuk untuknya, misalnya "Panggil
// check_payment_status" atau "persis seperti di hasil tool". Kalimat seperti itu tidak ditampilkan ke pemilik. Aslinya tetap ada
// di tampilan teknis.
export function forOwner(text: string): string {
  const sentences = text.split(/(?<=[.!?;])\s+/).filter((sentence) => !FOR_MODEL.test(sentence));
  return (sentences.join(" ").replace(/;$/, ".") || text).replaceAll(/"([^"]*)"/g, "“$1”");
}

const PLAIN: [RegExp, string][] = [
  [/\bawaiting_payment\b/g, "belum dibayar"],
  [/>\s?(?=\d)/g, "lebih dari "],
  [/\bquote_id\b/g, "kutipan ongkir"],
  [/\bSKU\b/g, "kode barang"],
  [/\bhasil tool\b/g, "catatan toko"],
  [/\bkemampuan tool(?:-ku| saya| yang tersedia)?\b/g, "kemampuan saya"],
  [/ oleh tool\b/g, ""],
  [/\btool\b/g, "alat"],
];

// Rencana, alasan, dan ringkasan yang ditulis AI kadang memakai istilah dari kode. Yang ada padanannya diganti, sisanya disaring seperti
// di atas. Dikerjakan per baris, karena ringkasannya bisa berupa daftar.
export const inPlainWords = (text: string) =>
  PLAIN.reduce((said, [term, plain]) => said.replaceAll(term, plain), text)
    .split("\n")
    .map(forOwner)
    .join("\n");
