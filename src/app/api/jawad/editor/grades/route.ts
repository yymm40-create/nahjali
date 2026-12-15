import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { requireEditorApiUser } from "@/lib/jawad/server/access";
import { deleteGrade, listGrades, saveGrade } from "@/lib/editor/saved-grades";

export const dynamic = "force-dynamic";

/** «💾 تلويناتي»: GET the person's saved grades; POST { name, grades, color } saves one; DELETE ?id= removes one. */
export const GET = handle(async () => {
  const { user } = await requireEditorApiUser();
  return NextResponse.json({ list: await listGrades(user.id) }, { headers: { "Cache-Control": "no-store" } });
});
export const POST = handle(async (req: Request) => {
  const { user } = await requireEditorApiUser();
  return NextResponse.json({ list: await saveGrade(user.id, (await req.json().catch(() => ({}))) as Record<string, unknown>) });
});
export const DELETE = handle(async (req: Request) => {
  const { user } = await requireEditorApiUser();
  return NextResponse.json({ list: await deleteGrade(user.id, new URL(req.url).searchParams.get("id")) });
});
