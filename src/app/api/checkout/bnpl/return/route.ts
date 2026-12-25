import { NextResponse } from "next/server";
import { readBnpl } from "@/lib/credits/bnpl";
import { settleBnpl } from "@/lib/credits/checkout-settle";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The buyer is back from «تابي» / «تمارا». `ref` is our own id; `r` (ok, cancel, failure) only picks the words shown: whether it
 * was paid is READ from the provider. Not paid → the same checkout page again, with the reason.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const ref = q.get("ref") ?? "";
  const go = (to: string) => NextResponse.redirect(new URL(to, req.url), 303);
  const r = await settleBnpl(ref).catch((e) => {
    console.error("bnpl return", ref, e);
    return null;
  });
  if (r?.paid) return go(r.to);
  const row = await readBnpl(ref).catch(() => null);
  if (!row) return go("/jawad-ai");
  const why = q.get("r") === "cancel" ? "cancel" : q.get("r") === "failure" ? "failure" : "wait";
  return go(`/jawad-ai/checkout?t=${encodeURIComponent(row.t)}&later=${row.provider}-${why}`);
}
