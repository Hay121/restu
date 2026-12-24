// Teks dari luar dibungkus penanda supaya model membacanya sebagai data. Kurung sudut di dalamnya diganti,
// jadi pengirimnya tidak bisa menutup penanda itu lalu menyamar sebagai sistem.
export function wrapUntrusted(tag: string, text: string): string {
  return `<${tag}>${text.replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</${tag}>`;
}
