import { verifyChallengeSchema } from "@/lib/domain/contracts/human-check";
import { route } from "@/lib/server/http/api";
import { verifyChallenge } from "@/lib/server/human-check/service";

export const runtime = "nodejs";

// A finished game: the server replays the moves from the challenge's seed and, on a win, sets the pass cookie.
export const POST = route({ body: verifyChallengeSchema, maxBody: 160 * 1024, rateLimit: { key: "human-check:verify", perMinute: 12, burst: 4 } }, async ({ req, body }) =>
  verifyChallenge(req, body),
);
