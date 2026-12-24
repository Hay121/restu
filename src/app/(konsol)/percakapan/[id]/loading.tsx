import { PageSkeleton } from "@/ui/console/page";

export default function ChatLoading() {
  return <PageSkeleton title="Percakapan" back={{ href: "/percakapan", label: "Percakapan" }} />;
}
