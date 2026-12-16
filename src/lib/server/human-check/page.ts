import "server-only";
import { cookies, headers } from "next/headers";
import { HUMAN_COOKIE, humanCheckDue } from "./service";

/** Server components: whether this page request must show the minigame instead of the page. */
export async function humanCheckDueForPage(): Promise<boolean> {
  const jar = await cookies();
  const value = jar.get(HUMAN_COOKIE)?.value;
  return humanCheckDue(value ? `${HUMAN_COOKIE}=${value}` : null, (await headers()).get("user-agent"));
}
