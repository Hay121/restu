"use client";

import { useEffect, useState, type SubmitEvent } from "react";

const GIVE_UP_MS = 15_000;

// Formulir biasa, jadi tetap berfungsi sebelum JavaScript selesai dimuat.
export function StartDemoButton() {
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
    <form action="/api/demo/start" method="post" onSubmit={handleSubmit}>
      <button
        aria-disabled={sending}
        className="min-h-13 w-full cursor-pointer rounded-m bg-tinta px-8 text-lg font-semibold text-kertas hover:bg-tinta/90 aria-disabled:cursor-progress aria-disabled:bg-tinta/80 sm:w-auto"
      >
        {sending ? "Menyiapkan toko…" : "Coba demo"}
      </button>
    </form>
  );
}
