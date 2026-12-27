import { formatWib } from "@/lib/time";
import { StatusBadge } from "./status-badge";

// Ketiganya ditanam saat build oleh next.config.ts.
const commit = process.env.BUILD_COMMIT ?? "";
const builtAt = new Date(process.env.BUILD_TIME ?? 0);
const repoUrl = process.env.REPO_URL;

// Tepinya mengikuti isi halamannya: halaman depan lebih sempit, konsol selebar layar. Jarak bawahnya tempat bilah yang
// menempel di dasar layar ponsel: menu utama di konsol, dan "Coba demo" di halaman depan.
const EDGES = "max-w-[90rem] px-5 lg:px-7 in-[body:has(#konsol)]:max-w-none max-lg:in-[body:has(#konsol)]:pb-[calc(70px+env(safe-area-inset-bottom))]";
const LANDING_EDGES =
  "in-[body:has(#bilah-coba)]:max-w-[82rem] in-[body:has(#bilah-coba)]:px-4.5 md:in-[body:has(#bilah-coba)]:px-10 lg:in-[body:has(#bilah-coba)]:px-10 max-md:in-[body:has(#bilah-coba)]:pb-32";

// Versi di sini harus sama dengan commit di GitHub: bukti situs ini dibuat dari kode yang dikumpulkan.
export function SiteFooter() {
  const team = process.env.TEAM_NAME;
  return (
    <footer className={`mx-auto mt-auto w-full text-sm ${EDGES} ${LANDING_EDGES}`}>
      <div className="flex flex-col gap-x-8 gap-y-1 border-t-[1.5px] border-tinta/35 pt-3 pb-5 md:flex-row md:items-center md:justify-between">
        <div className="space-y-0.5">
          <p>Karya {team && `tim ${team} `}untuk Tech League 2026, GDG on Campus IPB University.</p>
          <p>
            Versi {commit}, dibuat {formatWib(builtAt)}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-x-6">
          <StatusBadge />
          {repoUrl && (
            <a className="inline-flex min-h-11 items-center font-bold underline decoration-[1.5px] underline-offset-4 hover:decoration-[3px]" href={repoUrl}>
              Kode sumber di GitHub
            </a>
          )}
        </div>
      </div>
    </footer>
  );
}
