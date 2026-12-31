// «ثواني الدورة» (config/course-seconds.ts): each account's free seconds and what took them. Server only.
//
// Kept in jawad_settings («course-sec:<user id>», no migration): the key is unique, so an account gets them once for good.
// Every change is written only over the exact version it was read from (`rev`), so two generations at the same moment can
// never take the same second. A free job's key starts with «course:<free>/<of>:», so its price is known when it is done.

import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { COURSE_SAYS } from "@config/course-seconds";

const db = () => createAdminClient();
export const SECONDS_PREFIX = "course-sec:";
export const secondsKey = (userId: string) => `${SECONDS_PREFIX}${userId}`;

/** What a generation takes: `free` of the `of` seconds the provider bills for it. */
export interface CourseShare {
  free: number;
  of: number;
}
export interface CourseWallet {
  rev: number;
  total: number;
  /** the course the seconds came with: it has to stay open on the account */
  course: string;
  /** a keyed hash of the e-mail, so one seat does not open the seconds on a second account */
  who: string;
  at: string;
  uses: { job: string; free: number }[];
}

export const secondsLeft = (w: Pick<CourseWallet, "total" | "uses"> | null) => (w ? Math.max(0, w.total - w.uses.reduce((n, u) => n + u.free, 0)) : 0);

const JOB = /^course:(\d+)\/(\d+):/;
export const courseJobKey = (s: CourseShare, key: string) => `course:${s.free}/${s.of}:${key}`;
/** The part of a job's cost its person pays (1: all of it, as every job without free seconds). */
export function paidShare(key: string | null | undefined): number {
  const m = JOB.exec(key ?? "");
  return m && Number(m[2]) > 0 ? Math.max(0, 1 - Number(m[1]) / Number(m[2])) : 1;
}

async function read(userId: string): Promise<CourseWallet | null> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", secondsKey(userId)).maybeSingle();
  if (error) throw error;
  return (data?.value as CourseWallet | undefined) ?? null;
}

const TRIES = 12;
/** Writes `change` over the version it was made from; read again and tried again when somebody else wrote first. */
async function change(userId: string, make: (w: CourseWallet) => CourseWallet["uses"] | null): Promise<void> {
  for (let i = 0; i < TRIES; i++) {
    const w = await read(userId);
    const uses = w && make(w);
    if (!w || !uses) return;
    const { data, error } = await db().from("jawad_settings").update({ value: { ...w, uses, rev: w.rev + 1 }, updated_at: new Date().toISOString() }).eq("key", secondsKey(userId)).eq("value->>rev", String(w.rev)).select("key");
    if (error) throw error;
    if (data?.length) return;
    await new Promise((r) => setTimeout(r, 15 + Math.random() * 40));
  }
  throw new UserError(COURSE_SAYS.busy, 503);
}

/** Takes a job's free seconds, all of them or none: the price the person saw is never raised behind his back. */
export async function takeSeconds(userId: string, jobId: string, share: CourseShare): Promise<void> {
  let found = false;
  await change(userId, (w) => {
    found = true;
    if (secondsLeft(w) < share.free) throw new UserError(COURSE_SAYS.changed, 409);
    return [...w.uses, { job: jobId, free: share.free }];
  });
  if (!found) throw new UserError(COURSE_SAYS.changed, 409);
}

/** A job that failed gives its seconds back (once, however many times it is called). */
export const giveSecondsBack = (userId: string, jobId: string) => change(userId, (w) => (w.uses.some((u) => u.job === jobId) ? w.uses.filter((u) => u.job !== jobId) : null));
