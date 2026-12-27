const FOR_MODEL = /\b[a-z]+(_[a-z]+)+\b|\btool\b/;

// Alasan dan galat sebuah alat juga dibaca model, jadi sebagian kalimatnya petunjuk untuknya, misalnya "Panggil
// check_payment_status" atau "persis seperti di hasil tool". Kalimat seperti itu tidak ditampilkan ke pemilik. Aslinya tetap ada
// di tampilan teknis.
export function forOwner(text: string): string {
  const sentences = text.split(/(?<=[.!?;])\s+/).filter((sentence) => !FOR_MODEL.test(sentence));
  return (sentences.join(" ").replace(/;$/, ".") || text).replaceAll(/"([^"]*)"/g, "“$1”");
}
