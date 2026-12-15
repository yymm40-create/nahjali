// «قوالب الموشن» (Remotion, the owner 15 Dec 2026: «ريموشن… لما يسوي موشن جرافكس يطلع فالتايم لاين كذا»): a motion
// template rendered in the person's browser is kept WITH its file in the library — which template, its settings and its
// length — so the clip on the timeline opens again in the template's window, changes in place and is rendered again.

import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { stillOpen, type AssetRow, type EditorProject } from "./server";

/** The most a template's settings may weigh. */
export const RMT_MAX = 40_000;

/** `{ assetId, tpl: { id, props, seconds } }`: the template kept with its rendered file. */
export async function saveTplSource(p: EditorProject, b: { assetId?: unknown; tpl?: unknown }) {
  stillOpen(p);
  const { data } = await createAdminClient().from("editor_assets").select("*").eq("id", String(b.assetId ?? "")).eq("project_id", p.id).maybeSingle();
  const r = data as AssetRow | null;
  if (!r || r.kind !== "video") throw new UserError("ما لقينا مقطع الموشن.", 404);
  const t = b.tpl as { id?: unknown; props?: unknown; seconds?: unknown } | null;
  if (!t || typeof t.id !== "string" || !t.props || typeof t.props !== "object" || typeof t.seconds !== "number") throw new UserError("ما وصلت إعدادات القالب.", 400);
  const text = JSON.stringify({ id: t.id, props: t.props, seconds: t.seconds });
  if (text.length > RMT_MAX) throw new UserError("إعدادات القالب أكبر من اللي ينحفظ.", 400);
  await createAdminClient().from("editor_assets").update({ meta: { ...(r.meta ?? {}), rmt: JSON.parse(text) } }).eq("id", r.id);
  return { ok: true };
}
