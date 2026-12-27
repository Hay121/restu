const TOOL_NAME = /\b[a-z]+(_[a-z]+)+\b/;

// Alasan dan galat sebuah alat juga dibaca model, jadi sebagian kalimatnya petunjuk untuknya, misalnya "Panggil
// check_payment_status". Kalimat seperti itu tidak ditampilkan ke pemilik. Aslinya tetap ada di tampilan teknis.
export function forOwner(text: string): string {
  const sentences = text.split(/(?<=[.!?;])\s+/).filter((sentence) => !TOOL_NAME.test(sentence));
  return sentences.join(" ").replace(/;$/, ".") || text;
}
