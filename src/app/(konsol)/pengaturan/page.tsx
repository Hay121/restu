import type { Metadata } from "next";
import { checkHealth } from "@/agent/health";
import type { Tx } from "@/db/tenant";
import { readProfile } from "@/domain/store/profile";
import { readLinkStatus } from "@/domain/telegram/link";
import { env } from "@/lib/env";
import { TextLink } from "@/ui/console/link";
import { Page, Section } from "@/ui/console/page";
import { StoreProfile } from "@/ui/console/store-profile";
import { TelegramSettings } from "@/ui/console/telegram-settings";
import { NoStore } from "@/ui/no-store";
import { ResetDemoButton } from "@/ui/reset-demo-button";
import { OutsideServices } from "@/ui/service-status";
import { readPage } from "../open-console";

export const metadata: Metadata = { title: "Pengaturan" };

// Profil toko, akun Telegram pemilik, layanan luar, dan reset demo (PRD §7.5 S13).
export default async function SettingsPage() {
  const opened = await readPage(readSettings);
  const profile = opened?.content.profile;
  if (!opened || !profile) return <NoStore />;
  const { store, content } = opened;
  const health = await checkHealth();
  return (
    <Page title="Pengaturan">
      <div className="mt-5 grid max-w-3xl grid-cols-1 gap-10">
        <Section title="Profil toko">
          <StoreProfile profile={profile} />
        </Section>
        <Section title="Kartu Restu di Telegram">
          <TelegramSettings isOn={env().FEATURE_TELEGRAM} isShared={store.isShared} account={content.account} customerId={store.customerId} />
        </Section>
        <Section title="Layanan yang dipakai">
          <dl className="mt-3 divide-y divide-garis border-y border-garis">
            <OutsideServices health={health} />
          </dl>
          <TextLink href="/status">Status semua layanan</TextLink>
        </Section>
        <Section title="Isi toko demo">
          <p className="mt-2 mb-3 max-w-xl text-tinta-2">Kembalikan ke awal kalau kamu mau mencoba lagi dari nol.{content.account && " Tautan Telegram ikut terlepas."}</p>
          <ResetDemoButton isShared={store.isShared} />
        </Section>
      </div>
    </Page>
  );
}

const readSettings = async (tx: Tx) => ({ profile: await readProfile(tx), account: await readLinkStatus(tx) });
