import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { HumanCheckScreen } from "@/features/human-check/screen";
import { humanCheckDueForPage } from "@/lib/server/human-check/page";

export const metadata: Metadata = { title: "Security check" };

// The proxy rewrites every page request without a human-check pass to this page (the address bar keeps the page the
// visitor asked for, which loads after the win). Nothing else renders on it, so no page data is in the response.
export default async function HumanCheckPage() {
  await connection();
  if (!(await humanCheckDueForPage())) redirect("/");
  return <HumanCheckScreen />;
}
