import { useState, useSyncExternalStore } from "react";

// Ketikan yang belum terkirim, disimpan juga di tab peramban ini. Penyegaran konsol yang gagal, misalnya karena sinyal
// putus, membuat Next.js memuat ulang seluruh halamannya, dan isian yang hanya ada di state ikut hilang.
// key: id percakapan, kartu, atau toko yang ditulisi, supaya ketikan satu toko tidak muncul di toko lain. Tanpa key,
// ketikannya hanya ada selama halamannya terbuka.
export function useDraft(key?: string): [string, (text: string) => void] {
  // Server tidak tahu isi penyimpanan peramban, jadi yang tersimpan baru tampil sesudah halamannya hidup.
  const saved = useSyncExternalStore(neverChanges, () => (key ? readDraft(key) : ""), () => "");
  const [typed, setTyped] = useState<string | null>(null); // null: belum ada yang diketik sejak halamannya dibuka.
  function write(text: string) {
    setTyped(text);
    if (key) saveDraft(key, text);
  }
  return [typed ?? saved, write];
}

export const forgetDraft = (key: string) => saveDraft(key, "");

const neverChanges = () => () => {};
const nameOf = (key: string) => `ketikan-${key}`;
const readDraft = (key: string) => inStorage((storage) => storage.getItem(nameOf(key))) ?? "";
const saveDraft = (key: string, text: string) => inStorage((storage) => (text ? storage.setItem(nameOf(key), text) : storage.removeItem(nameOf(key))));

// Peramban bisa memblokir penyimpanannya. Ketikannya lalu hanya ada di layar, seperti isian biasa.
function inStorage<T>(action: (storage: Storage) => T): T | null {
  try {
    return action(window.sessionStorage);
  } catch {
    return null;
  }
}
