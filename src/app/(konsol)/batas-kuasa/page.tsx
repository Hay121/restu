import type { Metadata } from "next";
import { readMandate } from "@/agent/mandate/view";
import { readTrust } from "@/agent/trust/view";
import { listNotes, MAX_NOTES, NOTE_LENGTH } from "@/domain/notes/owner-notes";
import { env } from "@/lib/env";
import { BranchLink } from "@/ui/console/branches";
import { Page } from "@/ui/console/page";
import { Drawer } from "@/ui/mandate/drawer";
import { MandateForm } from "@/ui/mandate/mandate-form";
import { OwnerNotes } from "@/ui/mandate/owner-notes";
import { Trust } from "@/ui/mandate/trust";
import { NoStore } from "@/ui/no-store";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Batas Kuasa" };

export default async function MandatePage() {
  const opened = await readPage(async (tx) => ({ mandate: await readMandate(tx), trust: await readTrust(tx), notes: await listNotes(tx) }));
  if (!opened) return <NoStore />;
  const { store, agent, content } = opened;
  const { mandate, trust, notes } = content;
  return (
    <Page
      title="Batas Kuasa"
      note={<p className="max-sm:hidden">Kamu yang menentukan sampai mana Restu boleh bekerja sendiri.</p>}
      action={env().FEATURE_BOUNDARY_LAB && <BranchLink from="/batas-kuasa" />}
    >
      <MandateForm initial={mandate} ownerName={store.ownerName} isPaused={agent.isPaused}>
        {/* FEATURE_TRUST mematikan keduanya sekaligus. */}
        {trust && (
          <>
            <Drawer title="Catatan Pemilik" note={notes.length > 0 ? `${notes.length} catatan` : "Kebiasaan toko yang perlu diingat Restu"}>
              <OwnerNotes notes={notes} max={MAX_NOTES} maxLength={NOTE_LENGTH} draftKey={`${store.slug}-catatan`} />
            </Drawer>
            <Drawer title="Naik Kepercayaan" note="Kapan Restu boleh mengusulkan batas baru">
              <Trust {...trust} />
            </Drawer>
          </>
        )}
      </MandateForm>
    </Page>
  );
}
