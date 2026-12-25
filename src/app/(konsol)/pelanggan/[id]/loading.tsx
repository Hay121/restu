import { PageSkeleton } from "@/ui/console/page";

export default function CustomerLoading() {
  return <PageSkeleton title="Profil pelanggan" back={{ href: "/pelanggan", label: "Pelanggan" }} />;
}
