import { Paperclip } from "lucide-react";
import type { ReactNode } from "react";
import type { CustomerProfile } from "@/domain/customers/list";
import { formatRupiah } from "@/lib/money";
import { FACES } from "@/ui/art/faces";
import { initialsOf, toneOf } from "@/ui/avatar";
import { Amount } from "@/ui/paper/amount";
import { Note } from "./note";

type Contact = Pick<CustomerProfile, "name" | "phone" | "address">;
type Props = { customer: Contact & Pick<CustomerProfile, "orderCount" | "totalSpentIdr">; children?: ReactNode };

// Kartu satu pelanggan: pas fotonya, kontaknya, dan belanjanya. Yang dihitung hanya pesanan yang ditagih dan tidak batal.
// children: jalan berikutnya, di bawah kartunya.
export const CustomerNote = ({ customer, children }: Props) => (
  <Note>
    <CustomerContact {...customer} />
    <dl className="mt-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-t-2 border-dashed border-garis pt-4">
      <div>
        <dt className="text-sm text-tinta-2">Pesanan</dt> <dd className="mt-1.5 text-3xl leading-none font-extrabold">{customer.orderCount}</dd>
      </div>
      <div className="ml-auto text-right">
        <dt className="text-sm text-tinta-2">Total belanja</dt>{" "}
        <dd className="mt-1.5 leading-none">
          <Amount text={formatRupiah(customer.totalSpentIdr)} max={2.25} share={0.62} />
        </dd>
      </div>
    </dl>
    {children}
  </Note>
);

export const CustomerContact = ({ name, phone, address }: Contact) => (
  <div className="flex flex-wrap gap-4">
    <Portrait name={name} />
    <dl className="grid min-w-0 grow basis-40 content-start gap-2">
      <div>
        <dt className="text-sm text-tinta-2">Telepon</dt> <dd className="font-bold">{phone}</dd>
      </div>
      <div>
        <dt className="text-sm text-tinta-2">Alamat</dt> <dd className="font-bold">{address?.city ?? "belum ada"}</dd>
        {address && <dd className="text-sm">{`${address.street}, ${address.postalCode}`}</dd>}
      </div>
    </dl>
  </div>
);

// Pas foto yang dijepit di kartunya. Yang tidak punya potret memakai inisialnya.
function Portrait({ name }: { name: string }) {
  const face = FACES.get(name);
  return (
    <span aria-hidden className="relative -mt-1 h-26 w-22 shrink-0 -rotate-2 self-start bg-kertas p-1.5 shadow-kertas">
      {face ? (
        <svg viewBox="0 0 48 48" className="size-full" preserveAspectRatio="xMidYMid slice">
          {face}
        </svg>
      ) : (
        <span className={`grid size-full place-items-center text-2xl font-extrabold text-kertas ${toneOf(name)}`}>{initialsOf(name)}</span>
      )}
      <Paperclip size={30} strokeWidth={2} className="absolute -top-4 left-1 -rotate-45 text-garis-kuat" />
    </span>
  );
}
