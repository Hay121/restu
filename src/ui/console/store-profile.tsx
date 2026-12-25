import type { StoreProfile as Profile } from "@/domain/store/profile";

// Yang dibaca Restu saat membalas dan kurir saat menjemput.
export function StoreProfile({ profile: { name, ownerName, phone, originAddress, originPostalCode, orderPrefix } }: { profile: Profile }) {
  const rows = [
    ["Nama toko", name],
    ["Pemilik", ownerName],
    ["Alamat pengirim", `${originAddress} ${originPostalCode}`],
    ["Telepon untuk kurir", phone || "Belum diisi"],
    ["Kode pesanan", `Diawali ${orderPrefix}`],
  ];
  return (
    <dl className="mt-3 divide-y divide-garis border-y border-garis">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-x-6 py-3 sm:grid-cols-[13rem_1fr]">
          <dt className="text-tinta-2">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
