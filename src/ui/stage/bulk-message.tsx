import { ChevronDown } from "lucide-react";
import { useState } from "react";
import type { BulkMessage, Recipient } from "@/db/schema";
import { Avatar } from "@/ui/avatar";
import { Unbroken } from "@/ui/unbroken";

export type BulkItem = BulkMessage & { isDropped: boolean };

// isFolded: kartunya berjajar dengan yang lain, jadi pesannya dibuka satu per satu.
type Props = { item: BulkItem; recipient: Recipient; isFolded?: boolean; onChange: (next: Partial<BulkItem>) => void };

// Satu pesan di kartu pesan massal: siapa penerimanya, dan apa yang akan ia baca.
export function MessageItem({ item, recipient, isFolded, onChange }: Props) {
  // Tombol yang ditekan hilang, jadi fokusnya pindah ke yang menggantikannya. Tidak saat suntingan lama dimuat lagi.
  const [isPressed, setPressed] = useState(false);

  function drop(isDropped: boolean) {
    setPressed(true);
    onChange({ isDropped });
  }

  if (item.isDropped) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-x-3 border-b-[1.5px] border-garis py-1.5 text-sm">
        <span className="text-tinta-2">{recipient.customerName} tidak dikirimi.</span>
        <button type="button" autoFocus={isPressed} onClick={() => drop(false)} className={SMALL_BUTTON}>
          Tetap kirim
        </button>
      </li>
    );
  }
  const words = <Words item={item} recipient={recipient} isFocused={isPressed} onText={(text) => onChange({ text })} onDrop={() => drop(true)} />;
  if (!isFolded) {
    return (
      <li className="border-b-[1.5px] border-garis pt-3">
        <Addressee {...recipient} />
        {words}
      </li>
    );
  }
  return (
    <li className="border-b-[1.5px] border-garis">
      <details open={isPressed} className="group">
        <summary className="cursor-pointer list-none py-2.5 [&::-webkit-details-marker]:hidden">
          <Addressee {...recipient}>
            <ChevronDown size={18} strokeWidth={2.2} aria-hidden className="ml-auto shrink-0 group-open:rotate-180 motion-safe:transition-transform" />
          </Addressee>
          <span className="mt-1.5 line-clamp-2 text-sm group-open:hidden">
            <Unbroken text={`“${item.text}”`} />
          </span>
        </summary>
        {words}
      </details>
    </li>
  );
}

const Addressee = ({ customerName, about, lastContact, children }: Recipient & { children?: React.ReactNode }) => (
  <div className="flex items-center gap-3">
    <Avatar name={customerName} />
    <div className="min-w-0">
      <h4 className="leading-snug font-bold">{customerName}</h4>
      <p className="text-sm text-tinta-2">
        <Unbroken text={about} />
      </p>
      {lastContact && <p className="text-sm font-semibold text-tunggu">{lastContact}</p>}
    </div>
    {children}
  </div>
);

type WordsProps = Pick<Props, "item" | "recipient"> & { isFocused: boolean; onText: (text: string) => void; onDrop: () => void };

function Words({ item, recipient: { customerName, orderCode }, isFocused, onText, onDrop }: WordsProps) {
  const [isEditing, setEditing] = useState(false);
  return (
    <>
      {isEditing ? (
        <textarea
          aria-label={`Pesan untuk ${customerName}`}
          autoFocus
          rows={3}
          maxLength={600}
          value={item.text}
          onChange={(event) => onText(event.target.value)}
          className="isian mt-2.5 block field-sizing-content max-h-64 w-full scroll-mb-44 resize-none text-sm"
        />
      ) : (
        <p className="mt-2.5 rounded-m rounded-tl-none bg-air px-3 py-2 text-sm wrap-anywhere whitespace-pre-line">
          <Unbroken text={item.text} />
        </p>
      )}
      {item.payment_link && <p className="mt-1 text-sm text-tinta-2">Tautan bayar <Unbroken text={orderCode} /> ditempelkan di akhir pesan.</p>}
      <div className="flex flex-wrap gap-x-4">
        <button type="button" aria-label={`${isEditing ? "Selesai menyunting" : "Sunting"} pesan untuk ${customerName}`} onClick={() => setEditing(!isEditing)} className={SMALL_BUTTON}>
          {isEditing ? "Selesai menyunting" : "Sunting"}
        </button>
        <button type="button" autoFocus={isFocused} aria-label={`Jangan kirim ke ${customerName}`} onClick={onDrop} className={SMALL_BUTTON}>
          Jangan kirim
        </button>
      </div>
    </>
  );
}

// scroll-mb: yang difokus lewat Tab tidak bersembunyi di balik tombol yang menempel di dasar kartu.
const SMALL_BUTTON = "min-h-11 scroll-mb-44 cursor-pointer text-sm font-bold underline decoration-[1.5px] underline-offset-4";
