import { Page } from "@/ui/console/page";
import { Printout } from "@/ui/paper/printout";
import { LoadingTrace } from "@/ui/trace/loading";

export default function TraceLoading() {
  return (
    <Page title="Jejak" back={{ href: "/jejak", label: "Jejak" }}>
      <div role="status" className="mt-15">
        <Printout className="min-h-96">
          <LoadingTrace />
        </Printout>
      </div>
    </Page>
  );
}
