import { HydrationBoundary } from "@tanstack/react-query";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { HumanCheckScreen } from "@/features/human-check/screen";
import { pageGate } from "@/lib/server/auth/gate";
import { humanCheckDueForPage } from "@/lib/server/human-check/page";
import { prefetchShell } from "@/lib/server/prefetch";

// Developer pages (/dev/kit, /dev/charts) for visual QA of the UI kit and every chart type. Not available in
// production builds.
export default async function DevLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();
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
