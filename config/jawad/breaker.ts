// «المولّد واقف مؤقتًا» (25 December 2026). The owner's numbers: 257 of 866 generations failed in 30 days, and 199 of them
// were the PLATFORM's own account at a provider (no balance, locked, overdue). Each of those people pressed, waited, and got
// «خطأ ٧٨٧». So a generator whose provider account refused twice in a row is paused for a few minutes: the next person is
// told at once, before anything is held or sent, to pick another generator. One generation that goes through opens it again.
// Counted per GENERATOR, not per provider: one provider runs dozens of models, and one model's refusal must not close them all.
// Pure: the server and the tests share it.

export const BREAKER = {
  /** platform-account refusals, inside `windowMs`, that pause the generator */
  faults: 2,
  windowMs: 10 * 60_000,
  /** how long it stays paused; then the next person is let through to try it */
  openMs: 10 * 60_000,
  /** a refusal this soon after a pause ended pauses it again at once */
  againMs: 30 * 60_000,
} as const;

export interface BreakerState {
  /** when its recent platform-account refusals happened (ms) */
  faults: number[];
  /** paused until this moment (ms); 0 = never paused */
  openUntil: number;
}

/** What the person is told. It never says why (the owner, 30 November 2026: the platform's account is never named to people). */
export const PAUSED_MESSAGE = "هذا المولّد واقف عندنا مؤقتًا. جرّب مولّد ثاني الحين، أو ارجع له بعد عشر دقايق. ما انخصم منك شي.";

export const breakerKey = (generatorId: string) => `breaker:${generatorId}`.slice(0, 64);

/** Is the generator paused at this moment? */
export const isPaused = (s: BreakerState | null | undefined, now = Date.now()) => !!s && s.openUntil > now;

/** The state after one more platform-account refusal now. */
export function afterFault(s: BreakerState | null | undefined, now = Date.now()): BreakerState {
  const faults = [...(s?.faults ?? []).filter((t) => now - t <= BREAKER.windowMs && t <= now), now].slice(-10);
  const soonAfterPause = !!s && s.openUntil > 0 && now >= s.openUntil && now - s.openUntil <= BREAKER.againMs;
  const pause = faults.length >= BREAKER.faults || soonAfterPause;
  return { faults, openUntil: pause ? now + BREAKER.openMs : (s?.openUntil ?? 0) };
}

/** Reads a saved state, or null when it is not one. */
export function readBreaker(raw: unknown): BreakerState | null {
  const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!v || !Array.isArray(v.faults)) return null;
  const faults = v.faults.filter((t): t is number => typeof t === "number" && Number.isFinite(t));
  return { faults, openUntil: typeof v.openUntil === "number" && Number.isFinite(v.openUntil) ? v.openUntil : 0 };
}
