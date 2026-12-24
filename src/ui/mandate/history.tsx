import type { MandateView } from "@/agent/mandate/view";

export function History({ versions }: { versions: MandateView["history"] }) {
  return (
    <section aria-labelledby="riwayat">
      <h2 id="riwayat" className="text-xl font-bold">
        Riwayat perubahan
      </h2>
      <ol className="mt-4">
        {versions.map(({ version, time, isByOwner, changes }) => (
          <li key={version} className="border-t border-garis py-3">
            <p className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-semibold">Versi {version}</span> <span className="text-sm text-tinta-2">{time}</span>
            </p>
            {isByOwner ? (
              <ul className="mt-1 text-sm">
                {changes.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm">Batas bawaan toko demo.</p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
