// Formulir biasa, jadi tetap berfungsi sebelum JavaScript selesai dimuat.
export function StartDemoButton() {
  return (
    <form action="/api/demo/start" method="post">
      <button className="min-h-13 w-full cursor-pointer rounded-m bg-tinta px-8 text-lg font-semibold text-kertas hover:bg-tinta/90 sm:w-auto">
        Coba demo
      </button>
    </form>
  );
}
