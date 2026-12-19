// «بداية ونهاية كل لقطة» (the owner, 20 December 2026, from the Anime Studio analysis): in the generation map the
// director writes where each generation STARTS and where it ENDS (who stands where, what they hold, what they wear, the
// light and the weather), and which generation it continues from. The website checks the chain (here, without AI) and
// gives the order to make them in: a generation that continues another is made after it, so its first frame can be
// taken from that one's last frame.

export interface ContinuityItem {
  id: string;
  name?: string;
  state_in?: string;
  state_out?: string;
  /** the generation this one continues from («GEN-03»), or "" when it starts fresh */
  after?: string;
}

export interface ContinuityIssue {
  id: string;
  text: string;
}

/** What is wrong with the chain: a missing link, a loop, a continuation placed before what it continues, a missing state. */
export function continuityIssues(map: ContinuityItem[]): ContinuityIssue[] {
  const out: ContinuityIssue[] = [];
  const index = new Map(map.map((g, i) => [g.id, i]));
  for (const [i, g] of map.entries()) {
    const after = (g.after ?? "").trim();
    if (!after) continue;
    if (after === g.id) out.push({ id: g.id, text: `${g.id} يكمّل من نفسه.` });
    else if (!index.has(after)) out.push({ id: g.id, text: `${g.id} يكمّل من ${after}، وهذا مو موجود في الخريطة.` });
    else {
      if (index.get(after)! > i) out.push({ id: g.id, text: `${g.id} يكمّل من ${after} اللي جاي بعده في الخريطة.` });
      const prev = map[index.get(after)!];
      if (!(prev.state_out ?? "").trim()) out.push({ id: g.id, text: `${after} ما له نهاية مكتوبة، و${g.id} يكمّل منه.` });
      if (!(g.state_in ?? "").trim()) out.push({ id: g.id, text: `${g.id} ما له بداية مكتوبة وهو يكمّل من ${after}.` });
    }
  }
  // a loop: following «after» never reaches a fresh start
  for (const g of map) {
    const seen = new Set<string>();
    let cur: string | undefined = g.id;
    while (cur && index.has(cur)) {
      if (seen.has(cur)) {
        out.push({ id: g.id, text: `${g.id} داخل حلقة: كل لقطة تكمّل من الثانية.` });
        break;
      }
      seen.add(cur);
      cur = (map[index.get(cur)!].after ?? "").trim() || undefined;
    }
  }
  return out.filter((x, i, a) => a.findIndex((y) => y.text === x.text) === i);
}

/** The order to make the generations in: each after the one it continues from, otherwise the map's order. */
export function generationOrder(map: ContinuityItem[]): string[] {
  const ids = new Set(map.map((g) => g.id));
  const done: string[] = [];
  const visiting = new Set<string>();
  const visit = (g: ContinuityItem) => {
    if (done.includes(g.id) || visiting.has(g.id)) return;
    visiting.add(g.id);
    const after = (g.after ?? "").trim();
    const prev = after && ids.has(after) ? map.find((x) => x.id === after) : undefined;
    if (prev) visit(prev);
    visiting.delete(g.id);
    if (!done.includes(g.id)) done.push(g.id);
  };
  for (const g of map) visit(g);
  return done;
}

/** What the director is told about the map's new fields. */
export const CONTINUITY_RULE_EN = `"state_in" / "state_out" / "after" (in every generation_map item): "state_in" — one Arabic line of exactly how the generation STARTS (where each character stands and faces, what they hold and wear, injuries or dirt, the light, time of day and weather); "state_out" — the same for how it ENDS; "after" — the ID of the generation it continues directly from (its first frame is that one's last moment), or "" when it starts fresh (a new place, a time jump, a cut to another line of action). When "after" is set, "state_in" must repeat that generation's "state_out" on everything that carries over — same positions, props, clothes, wounds and light — so the cut is seamless.`;
