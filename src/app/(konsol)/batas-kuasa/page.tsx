import { CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import { readMandate } from "@/agent/mandate/view";
import { readTrust } from "@/agent/trust/view";
import { listNotes, MAX_NOTES, NOTE_LENGTH } from "@/domain/notes/owner-notes";
import { Page } from "@/ui/console/page";
import { MandateForm } from "@/ui/mandate/mandate-form";
import { OwnerNotes } from "@/ui/mandate/owner-notes";
import { Trust } from "@/ui/mandate/trust";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Batas Kuasa" };

export default async function MandatePage() {
  const opened = await readPage(async (tx) => ({ mandate: await readMandate(tx), trust: await readTrust(tx), notes: await listNotes(tx) }));
  if (!opened) return <NoStore />;
  const { store, content } = opened;
  const { mandate, trust, notes } = content;
  return (
    <Page
      title="Batas Kuasa"
      note="Kamu yang menentukan sampai mana Restu boleh bekerja sendiri."
      action={
        <p className="flex items-center gap-2 font-bold">
          <CircleCheck size={20} strokeWidth={2} aria-hidden /> Versi {mandate.version} sedang berlaku
        </p>
      }
    >
      <MandateForm initial={mandate} ownerName={store.ownerName}>
        {/* FEATURE_TRUST mematikan keduanya sekaligus. */}
        {trust && (
          <>
            <OwnerNotes notes={notes} max={MAX_NOTES} maxLength={NOTE_LENGTH} draftKey={`${store.slug}-catatan`} />
            <Trust {...trust} />
          </>
        )}
      </MandateForm>
    </Page>
  );
}
