// Formulir biasa ke rute yang sama dengan tombol "Coba demo", jadi berfungsi tanpa JavaScript.
export const JudgeCodeForm = () => (
  <form action="/api/demo/start" method="post" className="max-w-sm">
    <label htmlFor="kode-juri" className="font-bold">
      Kode Juri
    </label>
    <div className="mt-1.5 flex flex-wrap gap-2.5">
      <input
        id="kode-juri"
        name="kode"
        required
        maxLength={100}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="isian min-w-0 flex-1 basis-40 text-base"
      />
      <button className="tombol tombol-polos tombol-kecil">Buka toko juri</button>
    </div>
  </form>
);
