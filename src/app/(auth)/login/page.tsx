import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/domain/contracts/auth";
import { LoginScreen } from "@/features/auth/login-screen";
import { GOOGLE_ACCOUNT_COOKIE, googleSignInEnabled, rememberedGoogleAccount } from "@/lib/server/auth/google";
import { principalFromCookies } from "@/lib/server/auth/principal";
import { setupRequired } from "@/lib/server/auth/setup";
import { authConfig } from "@/lib/server/env/config";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; step?: string }> }) {
  const { next, error, step } = await searchParams;
  if (authConfig().mode === "off") redirect(safeNext(next));
  if (await setupRequired()) redirect("/setup");
  if (await principalFromCookies()) redirect(safeNext(next));
  const google = googleSignInEnabled();
  const googleAccount = google ? rememberedGoogleAccount((await cookies()).get(GOOGLE_ACCOUNT_COOKIE)?.value) : null;
  return <LoginScreen next={next ? safeNext(next) : undefined} error={error?.slice(0, 200)} googleSignIn={google} googleAccount={googleAccount} codeStep={step === "2fa"} />;
}
