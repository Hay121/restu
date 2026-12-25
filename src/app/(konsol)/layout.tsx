import { env } from "@/lib/env";
import { ConsoleShell } from "@/ui/console/shell";
import { NoStore } from "@/ui/no-store";
import { openConsole } from "./open-console";

export default async function ConsoleLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const opened = await openConsole();
  if (!opened) return <NoStore />;
  const hidden = env().FEATURE_BOUNDARY_LAB ? [] : ["/uji-batas"];
  return (
    <ConsoleShell shell={opened.shell} hidden={hidden}>
      {children}
    </ConsoleShell>
  );
}
