import { describe, expect, it } from "vitest";
import { afterFault, BREAKER, breakerKey, isPaused, PAUSED_MESSAGE, readBreaker } from "@config/jawad/breaker";
import { isPlatformFault } from "@/lib/platform-fault";

const T = 1_800_000_000_000;

describe("«المولّد واقف مؤقتًا»: a generator pauses after the platform's account refuses it twice", () => {
  it("one refusal does not pause it; a second inside the window does", () => {
    const one = afterFault(null, T);
    expect(isPaused(one, T + 1)).toBe(false);
    const two = afterFault(one, T + 60_000);
    expect(isPaused(two, T + 60_001)).toBe(true);
    expect(two.openUntil).toBe(T + 60_000 + BREAKER.openMs);
  });

  it("two refusals far apart are not «in a row»", () => {
    const one = afterFault(null, T);
    const late = afterFault(one, T + BREAKER.windowMs + 1);
    expect(late.faults).toHaveLength(1);
    expect(isPaused(late, T + BREAKER.windowMs + 2)).toBe(false);
  });

  it("the pause ends by itself, and the next person is let through", () => {
    const two = afterFault(afterFault(null, T), T + 1000);
    expect(isPaused(two, two.openUntil - 1)).toBe(true);
    expect(isPaused(two, two.openUntil)).toBe(false);
  });

  it("a refusal soon after a pause ended pauses it again at once; much later it starts counting anew", () => {
    const two = afterFault(afterFault(null, T), T + 1000);
    const again = afterFault(two, two.openUntil + 5 * 60_000);
    expect(isPaused(again, two.openUntil + 5 * 60_000 + 1)).toBe(true);
    const muchLater = afterFault(two, two.openUntil + BREAKER.againMs + BREAKER.windowMs + 1);
    expect(isPaused(muchLater, two.openUntil + BREAKER.againMs + BREAKER.windowMs + 2)).toBe(false);
  });

  it("reads only a real state, and keys stay inside the settings table's key", () => {
    expect(readBreaker(null)).toBeNull();
    expect(readBreaker({ faults: "x" })).toBeNull();
    expect(readBreaker({ faults: [T, "bad"], openUntil: T + 5 })).toEqual({ faults: [T], openUntil: T + 5 });
    expect(breakerKey("x".repeat(100)).length).toBeLessThanOrEqual(64);
  });

  it("the words a person reads never name the platform's account, and are not masked as «خطأ ٧٨٧»", () => {
    expect(isPlatformFault(PAUSED_MESSAGE)).toBe(false);
    expect(PAUSED_MESSAGE).not.toMatch(/رصيد|حساب|مزوّد|وايد/);
  });
});
