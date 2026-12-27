import { BrainCircuit, Check, Database, LockKeyhole, QrCode, Truck, type LucideIcon } from "lucide-react";
import type { Health } from "@/agent/health";
import { formatWib } from "@/lib/time";
import { TourLink } from "./tour/tour-link";
import { VideoLink } from "./video-link";

const HEADLINE: Record<Health["status"], string> = {
  ok: "Semua layanan berjalan",
  terbatas: "Aplikasinya bisa dipakai, tetapi AI-nya sedang terbatas",
  gangguan: "Sedang ada gangguan. Coba lagi beberapa menit lagi",
};

type Mark = "ok" | "problem" | "note";
type Line = [mark: Mark, state: string, detail?: string];

const DATABASE: Record<Health["checks"]["database"], Line> = {
  ok: ["ok", "Berjalan."],
  gagal: ["problem", "Tidak menjawab.", "Toko demo belum bisa dibuka."],
  "tidak diketahui": ["note", "Belum diketahui."],
};
const ISOLATION: Record<Health["checks"]["isolation"], Line> = {
  ok: ["ok", "Berjalan.", "Data tiap toko terpisah di basis data."],
  gagal: ["problem", "Tidak berlaku.", "Jangan masukkan data apa pun dulu."],
  "tidak diketahui": ["note", "Belum diketahui, karena basis datanya tidak menjawab."],
};
const LLM: Record<Health["checks"]["llm"], Line> = {
  ok: ["ok", "Berjalan."],
  gangguan: ["problem", "Panggilan terakhirnya gagal.", "Agen mencoba lagi sendiri, dan pelanggan diberi tahu kalau tetap gagal."],
  "jatah habis": ["problem", "Jatah AI gratis untuk pengunjung hari ini sudah habis.", "Penuh lagi sekitar pukul 15.00 WIB."],
  "belum dicoba": ["note", "Belum dipakai dalam dua hari terakhir, jadi keadaannya belum diketahui."],
  "tanpa AI": ["note", "Sedang tanpa AI.", "Agen memutar naskah untuk langkah Panduan di Panggung Demo."],
  "tidak diketahui": ["note", "Belum diketahui, karena basis datanya tidak menjawab."],
};
// Yang nyata pun selalu mode uji: kunci mode asli ditolak saat aplikasinya dinyalakan (src/lib/env.ts).
const PAYMENTS: Record<Health["checks"]["payments"], Line> = {
  nyata: ["ok", "Memakai Xendit dalam mode uji.", "Tidak ada uang sungguhan yang berpindah."],
  simulasi: ["note", "Simulasi.", "Tidak ada uang yang berpindah."],
};
const SHIPPING: Record<Health["checks"]["shipping"], Line> = {
  nyata: ["ok", "Memakai Biteship dalam mode uji.", "Tidak ada kurir yang datang."],
  simulasi: ["note", "Simulasi.", "Tidak ada kurir yang datang."],
};

// Yang belum tentu berjalan atau hanya simulasi bergaris putus-putus.
const RING: Record<Mark, string> = {
  ok: "bg-air",
  problem: "bg-tolak/10 text-tolak",
  note: "border-[1.5px] border-dashed border-garis-kuat text-tinta-2",
};

export function ServiceStatus({ health, checkedAt }: { health: Health; checkedAt: Date }) {
  const { status, checks } = health;
  return (
    <>
      <p className="mt-2 text-xl font-bold">{status === "ok" && checks.llm === "tanpa AI" ? "Aplikasinya berjalan, tetapi sedang tanpa AI" : HEADLINE[status]}.</p>
      <dl className="@container mt-6 bg-kertas shadow-kertas">
        <Service name="Basis data" icon={Database} line={DATABASE[checks.database]} />
        <Service name="Pemisah antartoko" icon={LockKeyhole} line={ISOLATION[checks.isolation]} />
        <OutsideServices health={health} />
      </dl>
      <p className="mt-5 text-sm">
        Diperiksa {formatWib(checkedAt)}. Model AI dinilai dari panggilan terakhir agen, sedangkan pembayaran dan kurir dari pengaturannya. Halaman ini
        tidak memanggil ketiganya.
      </p>
      {status !== "ok" && (
        <p className="mt-4">
          <TourLink />
        </p>
      )}
      <VideoLink />
    </>
  );
}

// Layanan luar yang dipakai agen, sebagai baris-baris di dalam <dl className="@container">.
export function OutsideServices({ health: { checks, llm } }: { health: Health }) {
  const isUsingAi = checks.llm !== "tanpa AI" && llm.quotaUsedPct !== null;
  return (
    <>
      <Service name="Model AI" icon={BrainCircuit} line={LLM[checks.llm]}>
        {llm.lastAnswerAt && <> Terakhir menjawab {formatWib(new Date(llm.lastAnswerAt))}.</>}
        {isUsingAi && <> Jatah untuk pengunjung hari ini terpakai {llm.quotaUsedPct}%.</>}
      </Service>
      <Service name="Pembayaran" icon={QrCode} line={PAYMENTS[checks.payments]} />
      <Service name="Kurir" icon={Truck} line={SHIPPING[checks.shipping]} />
    </>
  );
}

type ServiceProps = { name: string; icon: LucideIcon; line: Line; children?: React.ReactNode };

const Service = ({ name, icon: Icon, line: [mark, state, detail], children }: ServiceProps) => (
  <div className="relative min-h-17 px-5 pt-16 pb-3 @3xs:pt-3 @3xs:pl-19 not-first:border-t-[1.5px] not-first:border-garis @xl:grid @xl:grid-cols-[11rem_1fr] @xl:items-center @xl:gap-x-6">
    <dt className="font-bold">
      <span aria-hidden className={`absolute top-3 left-5 grid size-11 place-items-center rounded-full ${RING[mark]}`}>
        <Icon size={20} strokeWidth={1.9} />
        {mark !== "note" && (
          <span className={`absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full border-2 border-kertas text-xs font-extrabold text-kertas ${mark === "ok" ? "bg-tinta" : "bg-tolak"}`}>
            {mark === "ok" ? <Check size={11} strokeWidth={4} /> : "!"}
          </span>
        )}
      </span>
      {name}
    </dt>
    <dd className="text-tinta-2">
      <span className={`font-bold ${mark === "problem" ? "text-tolak" : "text-tinta"}`}>{state}</span> {detail}
      {children}
    </dd>
  </div>
);
