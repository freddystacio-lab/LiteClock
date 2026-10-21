import { and, eq, isNull } from "void/db";
import type { CloudContext } from "void";
import { assertionChallenges } from "../../db/schema";
import { authDatabase } from "./database";

// Los challenges de aserción WebAuthn son de un solo uso.
// Se guarda solo el hash: el challenge en claro viaja al cliente y a la cookie firmada.

export const CHALLENGE_TTL_MS = 5 * 60 * 1000;

export type ChallengeOutcome = "ok" | "unknown" | "expired" | "used" | "other_staff";

export async function hashChallenge(challenge: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(challenge));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function issueChallenge(
  c: CloudContext,
  staffId: string,
  challenge: string,
  id: string,
): Promise<number> {
  const now = Date.now();
  const expiresAt = now + CHALLENGE_TTL_MS;
  await authDatabase(c)
    .insert(assertionChallenges)
    .values({
      id,
      staffId,
      challengeHash: await hashChallenge(challenge),
      issuedAt: new Date(now),
      expiresAt: new Date(expiresAt),
    });
  return expiresAt;
}

/**
 * Consume un challenge: solo puede gastarse una vez y solo por su propio titular.
 * La marca de `used_at` se hace con un UPDATE condicional para que dos peticiones
 * simultáneas no puedan usar el mismo challenge.
 */
export async function consumeChallenge(
  c: CloudContext,
  staffId: string,
  challenge: string,
): Promise<ChallengeOutcome> {
  const db = authDatabase(c);
  const challengeHash = await hashChallenge(challenge);
  const [row] = await db
    .select({
      id: assertionChallenges.id,
      staffId: assertionChallenges.staffId,
      expiresAt: assertionChallenges.expiresAt,
      usedAt: assertionChallenges.usedAt,
    })
    .from(assertionChallenges)
    .where(eq(assertionChallenges.challengeHash, challengeHash))
    .limit(1);
  if (!row) return "unknown";
  if (row.staffId !== staffId) return "other_staff";
  if (row.usedAt !== null) return "used";
  if (row.expiresAt.getTime() < Date.now()) return "expired";
  const consumed = await db
    .update(assertionChallenges)
    .set({ usedAt: new Date() })
    .where(and(eq(assertionChallenges.id, row.id), isNull(assertionChallenges.usedAt)))
    .returning({ id: assertionChallenges.id });
  return consumed.length > 0 ? "ok" : "used";
}
