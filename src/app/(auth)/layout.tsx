import { connection } from "next/server";
import { HumanCheckScreen } from "@/features/human-check/screen";
import { humanCheckDueForPage } from "@/lib/server/human-check/page";

// Sign-in pages: no app shell, rendered at request time (they depend on whether setup is still needed).
export default async function AuthGroupLayout({ children }: { children: React.ReactNode }) {
  await connection();
  if (await humanCheckDueForPage()) return <HumanCheckScreen />; // a forged pass cookie got past the proxy
  return children;
}
