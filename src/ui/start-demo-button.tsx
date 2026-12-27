"use client";

import { useEffect, useState, type SubmitEvent } from "react";

const GIVE_UP_MS = 15_000;
const LABELS = ["Coba demo", "Menyiapkan…"];

// Formulir biasa, jadi tetap berfungsi sebelum JavaScript selesai dimuat.
// className: untuk tempat yang memerlukan ukuran atau warna lain.
export function StartDemoButton({ isSmall = false, className = "" }: { isSmall?: boolean; className?: string }) {
  const [sending, setSending] = useState(false);

  // Tombol Back menampilkan halaman ini persis seperti saat ditinggalkan, jadi tombolnya dihidupkan sebelum pergi.
  useEffect(() => {
    const reset = () => setSending(false);
    window.addEventListener("pagehide", reset);
    return () => window.removeEventListener("pagehide", reset);
  }, []);

  // Tiap kiriman membuat satu toko dan memakai satu jatah. Klik beruntun tidak boleh menghabiskannya.
  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    if (sending) {
      event.preventDefault();
      return;
    }
    // Mode Presentasi ikut terbawa ke Panggung.
    event.currentTarget.action = `/api/demo/start${window.location.search}`;
    setSending(true);
    setTimeout(() => setSending(false), GIVE_UP_MS);
  }

  return (
    <form action="/api/demo/start" method="post" onSubmit={handleSubmit} className="flex">
      <button aria-disabled={sending} className={`tombol aria-disabled:cursor-progress ${isSmall ? "tombol-kecil" : "min-h-14 px-[min(2rem,6vw)] text-lg"} ${className}`}>
        {/* Tulisan satunya ikut ditakar walau tidak terlihat, jadi tombolnya tidak melebar saat ditekan. */}
        <span data-other={sending ? LABELS[0] : LABELS[1]} className="flex flex-col items-center after:invisible after:h-0 after:overflow-hidden after:content-[attr(data-other)]">
          {sending ? LABELS[1] : LABELS[0]}
        </span>
      </button>
    </form>
  );
}
