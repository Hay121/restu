import { ConsoleShell } from "@/ui/console/shell";
import { NoStore } from "@/ui/no-store";
import { openConsole } from "./open-console";

export default async function ConsoleLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const opened = await openConsole();
  if (!opened) return <NoStore />;
  return <ConsoleShell shell={opened.shell}>{children}</ConsoleShell>;
}
