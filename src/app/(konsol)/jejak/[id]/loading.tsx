import { PageSkeleton } from "@/ui/console/page";

export default function TraceLoading() {
  return <PageSkeleton title="Jejak" back={{ href: "/jejak", label: "Jejak" }} />;
}
