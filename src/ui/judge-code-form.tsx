// Formulir biasa ke rute yang sama dengan tombol "Coba demo", jadi berfungsi tanpa JavaScript.
export const JudgeCodeForm = () => (
  <form action="/api/demo/start" method="post" className="max-w-sm">
    <label htmlFor="kode-juri" className="text-sm font-semibold">
      Kode Juri
    </label>
    <div className="mt-1 flex flex-wrap gap-2">
      <input
        id="kode-juri"
        name="kode"
        required
        maxLength={100}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="min-h-11 min-w-0 flex-1 basis-40 rounded-s border border-garis-kuat bg-permukaan px-3 text-base"
      />
      <button className="min-h-11 cursor-pointer rounded-s border border-garis-kuat px-4 text-base font-semibold hover:bg-permukaan">
        Buka toko juri
      </button>
    </div>
  </form>
);
