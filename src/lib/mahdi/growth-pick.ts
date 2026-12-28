// «نرجستي وبيتي»: which habits the person chose to build with. Only those grow the plant and the house (the owner, 28 December 2026).
//
// Every choice is kept with its first day, so a change counts from that day on and what was built before it stays. The choices live
// beside the home's cards in `home_widgets` («build:2026-12-29:<id>,<id>»), so there is no migration to wait for. Pure functions.
import { isISODate, type ISODate } from "./engine/dates";
import type { GrowthPick } from "./engine/growth";

export const PICK_MAX = 10;
const MARK = "build:";
const KEPT = 40;
const ID = /^[\w:-]{1,64}$/;

export const isPickMark = (x: unknown): x is string => typeof x === "string" && x.startsWith(MARK);

/** The ids of a choice, checked: one to PICK_MAX, each once. Null when it is not a choice. */
export function readPickIds(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const ids = [...new Set(v)];
  return ids.length >= 1 && ids.length <= PICK_MAX && ids.every((x) => typeof x === "string" && ID.test(x)) ? (ids as string[]) : null;
}

/** The choices kept on the account, oldest first. */
export function readPicks(saved: unknown): GrowthPick[] {
  if (!Array.isArray(saved)) return [];
  const out: GrowthPick[] = [];
  for (const x of saved) {
    if (!isPickMark(x)) continue;
    const from = x.slice(MARK.length, MARK.length + 10);
    const ids = readPickIds(x.slice(MARK.length + 11).split(","));
    if (isISODate(from) && ids) out.push({ from, ids });
  }
  return out.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

/** What is saved after choosing `ids` today: a second choice on the same day replaces the first. The first day is always kept. */
export function withPick(saved: readonly string[] | null, today: ISODate, ids: readonly string[]): string[] {
  const before = readPicks(saved).filter((p) => p.from < today);
  const same = before.at(-1)?.ids.join() === ids.join();
  const picks = same ? before : [...before, { from: today, ids: [...ids] }];
  const kept = picks.length > KEPT ? [picks[0], ...picks.slice(1 - KEPT)] : picks;
  return [...(saved ?? []).filter((x) => !isPickMark(x)), ...kept.map((p) => `${MARK}${p.from}:${p.ids.join(",")}`)];
}
