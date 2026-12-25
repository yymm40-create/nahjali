import { NextResponse } from "next/server";
import { settleBnpl } from "@/lib/credits/checkout-settle";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * «تابي» / «تمارا» tell us a payment changed (a buyer who closed the page before coming back). Only OUR id in the body is used; the
 * payment itself is READ from the provider, so a forged call can do nothing. An answer outside 2xx makes them send it again.
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { order?: { reference_id?: unknown }; order_reference_id?: unknown };
  const id = typeof b.order?.reference_id === "string" ? b.order.reference_id : typeof b.order_reference_id === "string" ? b.order_reference_id : "";
  try {
    const r = await settleBnpl(id);
    if (!r) return NextResponse.json({ ok: false }, { status: 404 });
    return NextResponse.json({ ok: true, paid: r.paid });
  } catch (e) {
    console.error("bnpl webhook", id, e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
