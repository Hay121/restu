// Satu kejadian satu baris JSON, supaya log bisa dicari menurut toko dan run (PRD §6.10).
export function logError(event: string, ids: Record<string, string | undefined>, error: unknown) {
  console.error(JSON.stringify({ event, ...ids, error: describe(error) }));
}

// Galat Drizzle memuat semua nilai kueri di pesannya, termasuk nama dan alamat pelanggan. Karena itu, dari galat
// yang punya sebab, yang masuk log hanya jenis dan kodenya.
function describe(error: unknown): string {
  if (!(error instanceof Error)) return "galat tidak dikenal";
  const cause = error.cause as { name?: string; code?: string; constraint_name?: string } | undefined;
  if (!cause) return `${error.name}: ${error.message}`;
  return [error.name, cause.code ?? cause.name, cause.constraint_name].filter(Boolean).join(" ");
}
