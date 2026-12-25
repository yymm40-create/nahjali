// A small in-memory stand-in for the tables the referral and the contest read and write: enough of the query chain (filters, unique keys,
// `value->>field`) for the real server code to run on it.

type Row = Record<string, unknown>;
const KEY: Record<string, string> = { jawad_settings: "key", contest_entries: "asset_id" };

export function memoryDb() {
  const tables = new Map<string, Row[]>();
  const table = (n: string) => tables.get(n) ?? (tables.set(n, []), tables.get(n)!);
  const read = (r: Row, f: string) => {
    const [col, field] = f.split("->>");
    if (!field) return r[col];
    const v = (r[col] as Row | null)?.[field];
    return v == null ? null : String(v);
  };
  const from = (name: string) => {
    let op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
    let body: Row = {};
    let ignore = false;
    let cut: [number, number] | null = null;
    const where: ((r: Row) => boolean)[] = [];
    const run = () => {
      const t = table(name);
      const hit = t.filter((r) => where.every((w) => w(r)));
      if (op === "insert" || op === "upsert") {
        const k = KEY[name];
        const old = k ? t.find((r) => r[k] === body[k]) : undefined;
        if (old && op === "insert") return { data: null, error: { code: "23505", message: "duplicate key" } };
        if (old && !ignore) Object.assign(old, body);
        if (!old) t.push(structuredClone(body));
        return { data: [body], error: null };
      }
      if (op === "update") hit.forEach((r) => Object.assign(r, structuredClone(body)));
      if (op === "delete") tables.set(name, t.filter((r) => !hit.includes(r)));
      return { data: structuredClone(cut ? hit.slice(cut[0], cut[1] + 1) : hit), error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      insert: (b: Row) => ((op = "insert"), (body = b), q),
      upsert: (b: Row, o?: { ignoreDuplicates?: boolean }) => ((op = "upsert"), (body = b), (ignore = !!o?.ignoreDuplicates), q),
      update: (b: Row) => ((op = "update"), (body = b), q),
      delete: () => ((op = "delete"), q),
      eq: (f: string, v: unknown) => (where.push((r) => read(r, f) === v), q),
      lt: (f: string, v: string) => (where.push((r) => String(read(r, f)) < v), q),
      in: (f: string, v: unknown[]) => (where.push((r) => v.includes(read(r, f))), q),
      like: (f: string, v: string) => (where.push((r) => String(read(r, f)).startsWith(v.replace(/%$/, ""))), q),
      order: () => q,
      limit: () => q,
      range: (a: number, b: number) => ((cut = [a, b]), q),
      maybeSingle: async () => {
        const r = run();
        return r.error ? r : { data: (r.data as Row[])[0] ?? null, error: null };
      },
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    return q;
  };
  return { from, table, clear: () => tables.clear() };
}
