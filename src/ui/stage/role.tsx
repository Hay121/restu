import { ChevronDown } from "lucide-react";
import { Avatar } from "@/ui/avatar";

type Customer = { id: string; name: string };
// cast: nama pemeran di Panduan, menurut urutan langkahnya.
export type Role = { customers: Customer[]; customerId: string; cast: string[]; onPick: (customerId: string) => void };

const QUICK = 3;

// Pemeran lain, tinggal disentuh. Tombolnya tetap di tempatnya saat isinya berganti, jadi fokusnya tidak hilang.
export function QuickRoles({ customers, customerId, cast, onPick }: Role) {
  const others = cast.flatMap((name) => customers.filter((customer) => customer.name === name && customer.id !== customerId)).slice(0, QUICK);
  return (
    <div role="group" aria-label="Ganti pelanggan" className="flex gap-1.5">
      {others.map(({ id, name }, index) => (
        <button key={index} type="button" title={name} aria-label={`Jadi ${name}`} onClick={() => onPick(id)} className="cursor-pointer rounded-full hover:shadow-angkat motion-safe:transition-transform motion-safe:hover:-translate-y-0.5 @max-2xs:nth-3:hidden">
          <Avatar name={name} />
        </button>
      ))}
    </div>
  );
}

const LABEL = "text-xs leading-none text-tinta-2 lg:text-tinta-pudar";

// Siapa yang memegang ponselnya. Isiannya menjangkau sampai labelnya, jadi seluruhnya bisa disentuh.
export const RolePicker = ({ customers, customerId, onPick }: Role) => (
  <label className="relative flex min-w-0 grow flex-col">
    <span className={LABEL}>Kamu sebagai</span>
    <select
      value={customerId}
      onChange={(event) => onPick(event.target.value)}
      className="-mt-3.5 min-h-11 min-w-0 cursor-pointer appearance-none truncate pt-3.5 pr-6 font-extrabold max-lg:border-b-2 max-lg:border-tinta lg:-outline-offset-1 lg:outline-kertas"
    >
      {customers.map(({ id, name }) => (
        <option key={id} value={id} className="bg-kertas text-tinta">
          {name}
        </option>
      ))}
    </select>
    <ChevronDown size={18} strokeWidth={2.4} className="pointer-events-none absolute right-0 bottom-1.5" aria-hidden />
  </label>
);

// Di rekaman Mode Tur orangnya tidak bisa diganti.
export const FixedRole = ({ name }: { name: string }) => (
  <p className="flex min-w-0 grow flex-col gap-1.5">
    <span className={LABEL}>Pelanggan</span>
    <span className="truncate leading-none font-extrabold">{name}</span>
  </p>
);
