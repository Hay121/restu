import { formatWib } from "@/lib/time";

// Ketiganya ditanam saat build oleh next.config.ts.
const commit = process.env.BUILD_COMMIT ?? "";
const builtAt = new Date(process.env.BUILD_TIME ?? 0);
const repoUrl = process.env.REPO_URL;

// Versi di sini harus sama dengan commit di GitHub: bukti situs ini dibuat dari kode yang dikumpulkan.
export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-garis text-sm text-tinta-2">
      <div className="mx-auto flex max-w-6xl flex-col gap-x-8 gap-y-2 px-5 py-6 md:flex-row md:items-center md:justify-between">
        <p>Karya untuk Tech League 2026, GDG on Campus IPB University.</p>
        {repoUrl && (
          <a
            className="inline-flex min-h-11 items-center font-semibold text-tinta underline underline-offset-4 md:ml-auto"
            href={repoUrl}
          >
            Kode sumber di GitHub
          </a>
        )}
        <p>
          Versi {commit}, dibuat {formatWib(builtAt)}
        </p>
      </div>
    </footer>
  );
}
