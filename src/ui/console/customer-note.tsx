import type { CustomerProfile } from "@/domain/customers/list";
import { formatRupiah } from "@/lib/money";
import { Note, NoteLine } from "./note";

// Kontak dan belanja satu pelanggan. Yang dihitung hanya pesanan yang ditagih dan tidak batal.
export const CustomerNote = ({ customer: { phone, address, orderCount, totalSpentIdr } }: { customer: CustomerProfile }) => (
  <Note>
    <dl className="grid gap-1">
      <NoteLine label="Telepon">{phone}</NoteLine>
      <NoteLine label="Alamat" detail={address && `${address.street}, ${address.city} ${address.postalCode}`}>
        {address ? "" : "belum ada"}
      </NoteLine>
    </dl>
    <dl className="mt-4 grid gap-1 border-t border-dashed border-garis-kuat pt-3">
      <NoteLine label="Pesanan">{orderCount}</NoteLine>
      <NoteLine label="Total belanja" isMain>
        {formatRupiah(totalSpentIdr)}
      </NoteLine>
    </dl>
  </Note>
);
