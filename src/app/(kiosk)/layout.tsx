import { HydrationBoundary } from "@tanstack/react-query";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { HumanCheckScreen } from "@/features/human-check/screen";
import { pageGate } from "@/lib/server/auth/gate";
import { humanCheckDueForPage } from "@/lib/server/human-check/page";
import { prefetchShell } from "@/lib/server/prefetch";

// Kiosk pages (TV mode): no sidebar or header, same data prefetch as the app shell.
export default async function KioskLayout({ children }: { children: React.ReactNode }) {
  await connection();
  // the proxy only glances at the pass cookie; a forged one ends here, before any data is prefetched
  if (await humanCheckDueForPage()) return <HumanCheckScreen />;
  const gate = await pageGate();
  if (gate.redirectTo) redirect(gate.redirectTo);
  return (
    <HydrationBoundary state={await prefetchShell()}>
      <Suspense fallback={null}>{children}</Suspense>
    </HydrationBoundary>
  );
}
