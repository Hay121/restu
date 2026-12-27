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
      {/* Di ponsel berurutan. Di layar lebar, reset demonya naik ke bawah kartu nama tokonya. */}
      <div className="mt-4 grid grid-cols-1 gap-x-10 gap-y-9 @3xl:grid-cols-2 @3xl:grid-rows-[auto_1fr]">
        <Section title="Profil toko">
          <StoreProfile profile={profile} />
        </Section>
        <div className="grid min-w-0 content-start gap-y-9 @3xl:col-start-2 @3xl:row-span-2 @3xl:row-start-1">
          <Section title="Kartu Restu di Telegram">
            <TelegramSettings isOn={env().FEATURE_TELEGRAM} isShared={store.isShared} account={content.account} customerId={store.customerId} />
          </Section>
          <Section title="Layanan yang dipakai" action={<TextLink href="/status">Status lengkap</TextLink>}>
            <dl className="@container mt-2 bg-kertas shadow-kertas">
              <OutsideServices health={health} />
            </dl>
          </Section>
        </div>
        <Section title="Isi toko demo">
          <p className="mt-1 mb-3">Kembalikan ke awal kalau kamu mau mencoba lagi dari nol.{content.account && " Tautan Telegram ikut terlepas."}</p>
          <ResetDemoButton isShared={store.isShared} />
        </Section>
      </div>
    </Page>
  );
}

const readSettings = async (tx: Tx) => ({ profile: await readProfile(tx), account: await readLinkStatus(tx) });
