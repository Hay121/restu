import type { MandateView } from "@/agent/mandate/view";
import { Section } from "@/ui/console/page";
import { Printout, PrintLine } from "@/ui/paper/printout";

export const History = ({ versions }: { versions: MandateView["history"] }) => (
  <Section id="riwayat" title="Riwayat perubahan">
    <Printout className="mt-6">
      <ol>
        {versions.map(({ version, time, isByOwner, changes }, index) => (
          <PrintLine
            key={version}
            title={
              <span className="flex flex-wrap justify-between gap-x-4">
                <span>
                  Versi {version}
                  {index === 0 && ", sedang berlaku"}
                </span>{" "}
                <span className="font-medium text-arsip-teks">{time}</span>
              </span>
            }
            detail={isByOwner ? changes.map((change) => <p key={change}>{change}</p>) : "Batas bawaan toko demo."}
          />
        ))}
      </ol>
    </Printout>
  </Section>
);
