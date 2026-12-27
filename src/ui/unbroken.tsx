import { Fragment } from "react";

// Yang tidak boleh terpatah ke dua baris: takaran dari angkanya ("200 g"), dan kode pesanan atau nomor resi di tanda
// hubungnya. Kodenya tidak diganti hurufnya, supaya tetap benar saat disalin.
export const keepUnits = (text: string) => text.replaceAll(/(\d) (?=\p{L}+\b)/gu, "$1\u00a0");

export const Unbroken = ({ text }: { text: string }) =>
  text.split(/([A-Z]{3,}-\d+)/).map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      <Fragment key={index}>{keepUnits(part)}</Fragment>
    ),
  );
