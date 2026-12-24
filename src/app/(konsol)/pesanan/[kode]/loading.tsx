import { PageSkeleton } from "@/ui/console/page";

export default function OrderLoading() {
  return <PageSkeleton title="Rincian pesanan" back={{ href: "/pesanan", label: "Pesanan" }} />;
}
