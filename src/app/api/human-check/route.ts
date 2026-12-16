import { newChallengeSchema } from "@/lib/domain/contracts/human-check";
import { route } from "@/lib/server/http/api";
import { issueChallenge } from "@/lib/server/human-check/service";

export const runtime = "nodejs";

// Deal a new minigame for the human check (POST: it opens a single-use challenge on the server).
export const POST = route({ body: newChallengeSchema, maxBody: 1024, rateLimit: { key: "human-check:new", perMinute: 20, burst: 10 } }, async ({ req, body }) =>
  issueChallenge(req, body.skip, body.wins),
);
