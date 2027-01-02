// The film maker's tables in memory, for a test that runs the real server code: `h.tables` is what is in them.

type Row = Record<string, unknown>;

export function filmDb(h: { tables: Record<string, Row[]>; n: number }) {
  const from = (table: string) => {
    const rows = () => (h.tables[table] ??= []);
    const tests: ((r: Row) => boolean)[] = [];
    let op = "select", payload: Row | Row[] = {}, back = false;
    const run = () => {
      if (op === "insert") {
        // (one row, or a list of them)
        const made = [payload].flat().map((v): Row => ({ id: `${table}-${++h.n}`, created_at: new Date(1e12 + h.n * 1000).toISOString(), ...structuredClone(v) }));
        rows().push(...made);
        return { data: Array.isArray(payload) ? made : made[0], count: made.length, error: null };
      }
      const hit = rows().filter((r) => tests.every((t) => t(r)));
      if (op === "update") for (const r of hit) Object.assign(r, structuredClone(payload));
      if (op === "delete") h.tables[table] = rows().filter((r) => !hit.includes(r));
      return { data: structuredClone(back ? [...hit].reverse() : hit), count: hit.length, error: null };
    };
    const one = () => ((r) => ({ ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data }))(run());
    const q: Record<string, unknown> = {
      select: () => q, limit: () => q,
      order: (_k: string, o?: { ascending?: boolean }) => ((back = o?.ascending === false), q),
      insert: (v: Row | Row[]) => ((op = "insert"), (payload = v), q),
      // (kept as one more row: the readers take the last one)
      upsert: (v: Row) => ((op = "insert"), (payload = v), q),
      update: (v: Row) => ((op = "update"), (payload = v), q),
      delete: () => ((op = "delete"), q),
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      neq: (k: string, v: unknown) => (tests.push((r) => r[k] !== v), q),
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
      like: (k: string, v: string) => (tests.push((r) => String(r[k]).startsWith(v.replace("%", ""))), q),
      single: async () => one(), maybeSingle: async () => one(),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(ok(run())),
    };
    return q;
  };
  return () => ({ from });
}
