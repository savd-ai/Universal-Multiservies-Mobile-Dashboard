import { z } from "zod";
import type { Difficulty, GameKind, GameSpec } from "../human-check/games";
import { MAX_MOVES } from "../human-check/verify";

// The human check: a minigame every browser wins before any page or API answers (again after HUMAN_CHECK_HOURS).
// The server issues a seeded challenge, the browser sends the moves back, the server replays them.

export const GAME_KINDS = ["2048", "sweets", "slide", "lights"] as const satisfies readonly GameKind[];

export const newChallengeSchema = z.object({
  /** "Another game": never deal this kind again right away */
  skip: z.enum(GAME_KINDS).optional(),
  /** games this browser has won before: the first game is always 2048, the second Sweet swap */
  wins: z.number().int().min(0).max(1_000_000).optional(),
});

export const verifyChallengeSchema = z.object({
  id: z.string().min(16).max(64),
  moves: z.array(z.union([z.enum(["U", "D", "L", "R"]), z.number().int().min(0).max(255)])).min(1).max(MAX_MOVES),
  times: z.array(z.number().int().min(0).max(24 * 3_600_000)).min(1).max(MAX_MOVES),
});
export type VerifyChallengeRequest = z.infer<typeof verifyChallengeSchema>;

export interface ChallengeResponse {
  /** false when the check is off or this browser has already won */
  required: boolean;
  challenge: { id: string; spec: GameSpec; expiresAt: string } | null;
  difficulty: Difficulty;
  /** a win lasts this long in this browser */
  hours: number;
  /** reload the page when developer tools open or the gate's HTML is changed */
  antiTamper: boolean;
}

export type VerifyChallengeResponse = { ok: true } | { ok: false; reason: string; message: string };
