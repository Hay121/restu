import { Avatar } from "@/ui/avatar";
import { calledAs } from "./speech";

type Customer = { id: string; name: string };
// names: pemeran ceritanya, menurut urutannya.
export type CastProps = { customers: Customer[]; customerId: string; names: string[]; onPick: (customerId: string) => void };

// Siapa yang sedang kamu mainkan, tinggal sentuh wajahnya. Orang di luar cerita, misalnya yang percakapannya dibuka dari Kartu
// Restu, ikut tampil selama dibuka.
export function Cast({ customers, customerId, names, onPick }: CastProps) {
  const inStory = names.flatMap((name) => customers.find((customer) => customer.name === name) ?? []);
  const opened = customers.filter(({ id, name }) => id === customerId && !names.includes(name));
  return (
    <div role="group" aria-label="Ganti pelanggan" className="mb-2 grid shrink-0 auto-cols-fr grid-flow-col max-lg:mx-2 lg:mb-3">
      {[...inStory, ...opened].map(({ id, name }) => (
        <button
          key={id}
          type="button"
          value={id}
          aria-label={name}
          aria-pressed={id === customerId}
          onClick={() => onPick(id)}
          className="group flex cursor-pointer flex-col items-center gap-0.5 rounded-m pt-1.5 pb-1 text-xs font-semibold max-[19rem]:text-[4.4vw] aria-pressed:bg-kertas aria-pressed:font-extrabold aria-pressed:shadow-kertas"
        >
          <span className="rounded-full max-[19rem]:*:size-[14vw] motion-safe:transition-transform motion-safe:group-not-aria-pressed:group-hover:-translate-y-0.5">
            <Avatar name={name} />
          </span>
          {calledAs(name).replace("Pembeli ", "")}
        </button>
      ))}
    </div>
  );
}

// Di rekaman Mode Tur orangnya tidak bisa diganti.
export const FixedCast = ({ name }: { name: string }) => (
  <p className="mb-2 flex shrink-0 items-center gap-2.5 font-extrabold max-lg:mx-3.5 lg:mb-3">
    <Avatar name={name} size="s" /> <span className="truncate">{name}</span>
  </p>
);
