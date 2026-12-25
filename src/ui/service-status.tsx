import { CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";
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
type Line = [mark: Mark, text: string];

const DATABASE: Record<Health["checks"]["database"], Line> = {
  ok: ["ok", "Berjalan."],
  gagal: ["problem", "Tidak menjawab. Toko demo belum bisa dibuka."],
  "tidak diketahui": ["note", "Belum diketahui."],
};
const ISOLATION: Record<Health["checks"]["isolation"], Line> = {
  ok: ["ok", "Berjalan. Data tiap toko terpisah di basis data."],
  gagal: ["problem", "Tidak berlaku. Jangan masukkan data apa pun dulu."],
  "tidak diketahui": ["note", "Belum diketahui, karena basis datanya tidak menjawab."],
};
const LLM: Record<Health["checks"]["llm"], Line> = {
  ok: ["ok", "Berjalan."],
  gangguan: ["problem", "Panggilan terakhirnya gagal. Agen mencoba lagi sendiri, dan pelanggan diberi tahu kalau tetap gagal."],
  "jatah habis": ["problem", "Jatah AI gratis untuk pengunjung hari ini sudah habis. Penuh lagi sekitar pukul 15.00 WIB."],
  "belum dicoba": ["note", "Belum dipakai dalam dua hari terakhir, jadi keadaannya belum diketahui."],
  "tanpa AI": ["note", "Sedang tanpa AI. Agen memutar naskah untuk langkah Panduan di Panggung Demo."],
  "tidak diketahui": ["note", "Belum diketahui, karena basis datanya tidak menjawab."],
};
// Yang nyata pun selalu mode uji: kunci mode asli ditolak saat aplikasinya dinyalakan (src/lib/env.ts).
const PAYMENTS: Record<Health["checks"]["payments"], Line> = {
  nyata: ["ok", "Memakai Xendit dalam mode uji. Tidak ada uang sungguhan yang berpindah."],
  simulasi: ["note", "Simulasi. Tidak ada uang yang berpindah."],
};
const SHIPPING: Record<Health["checks"]["shipping"], Line> = {
  nyata: ["ok", "Memakai Biteship dalam mode uji. Tidak ada kurir yang datang."],
  simulasi: ["note", "Simulasi. Tidak ada kurir yang datang."],
};

const ICON: Record<Mark, React.ReactNode> = {
  ok: <CircleCheck size={20} strokeWidth={1.75} aria-hidden className="shrink-0" />,
  problem: <TriangleAlert size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-tolak" />,
  note: <CircleDashed size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-tinta-2" />,
};

export function ServiceStatus({ health, checkedAt }: { health: Health; checkedAt: Date }) {
  const { status, checks } = health;
  return (
    <>
      <p className="mt-4 text-lg">{status === "ok" && checks.llm === "tanpa AI" ? "Aplikasinya berjalan, tetapi sedang tanpa AI" : HEADLINE[status]}.</p>
      <dl className="mt-8 divide-y divide-garis border-y border-garis">
        <Service name="Basis data" line={DATABASE[checks.database]} />
        <Service name="Pemisah antartoko" line={ISOLATION[checks.isolation]} />
        <OutsideServices health={health} />
      </dl>
      <p className="mt-4 text-sm text-tinta-2">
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

// Layanan luar yang dipakai agen, sebagai baris-baris di dalam <dl>.
export function OutsideServices({ health: { checks, llm } }: { health: Health }) {
  const isUsingAi = checks.llm !== "tanpa AI" && llm.quotaUsedPct !== null;
  return (
    <>
      <Service name="Model AI" line={LLM[checks.llm]}>
        {llm.lastAnswerAt && <> Terakhir menjawab {formatWib(new Date(llm.lastAnswerAt))}.</>}
        {isUsingAi && <> Jatah untuk pengunjung hari ini terpakai {llm.quotaUsedPct}%.</>}
      </Service>
      <Service name="Pembayaran" line={PAYMENTS[checks.payments]} />
      <Service name="Kurir" line={SHIPPING[checks.shipping]} />
    </>
  );
}

const Service = ({ name, line: [mark, text], children }: { name: string; line: Line; children?: React.ReactNode }) => (
  <div className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[13rem_1fr]">
    <dt className="flex items-center gap-2 self-start font-semibold">
      {ICON[mark]} {name}
    </dt>
    <dd className="text-tinta-2 max-sm:pl-7">
      {text}
      {children}
    </dd>
  </div>
);
