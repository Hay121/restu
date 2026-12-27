type Card = { id: string; status: string };

// Kartu di tiap tempat di atas meja. row: id kartu yang terakhir terlihat, supaya yang baru dicap tetap di tempatnya dan yang
// lain tidak bergeser. Begitu semua tempatnya terpakai, kartu berikutnya menggantikan yang sudah selesai, kecuali freshIds:
// yang capnya belum sempat dilihat.
export function layOut<T extends Card>(cards: T[], row: string[], freshIds: string[], limit: number): T[] {
  const laid = row.flatMap((id) => cards.find((card) => card.id === id) ?? []);
  for (const card of cards) {
    if (card.status !== "pending" || row.includes(card.id)) continue;
    const done = laid.findIndex(({ id, status }) => status !== "pending" && !freshIds.includes(id));
    if (laid.length < limit) laid.push(card);
    else if (done >= 0) laid[done] = card;
  }
  return laid;
}

// Letak kartu yang diputuskan sesudah kartu ini: yang menunggu di kanannya, atau yang paling kiri. -1 bila tidak ada lagi.
export function nextAfter(laid: Card[], id: string | null): number {
  const at = laid.findIndex((card) => card.id === id);
  const right = laid.findIndex(({ status }, index) => index > at && status === "pending");
  return right >= 0 ? right : laid.findIndex(({ status }) => status === "pending");
}
