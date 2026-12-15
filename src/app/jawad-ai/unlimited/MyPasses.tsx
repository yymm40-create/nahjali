import TryModel from "@/components/jawad/models/TryModel";
import type { UnlimitedUse } from "@/lib/jawad/server/unlimited";
import { unlimitedPass, UNLIMITED } from "@config/jawad/unlimited";

/** The settings a pass covers (its quality, a video at most its length), so «جرّب» opens the studio already on them. */
const settingsOf = (key: string): Record<string, string | number> => {
  const p = unlimitedPass(key);
  if (!p) return {};
  return { ...Object.fromEntries(Object.entries(p.match).map(([k, v]) => [k, v[0]])), ...(p.kind === "video" ? { duration: Math.min(10, UNLIMITED.maxVideoSec) } : {}) };
};

const when = (iso: string) => new Date(iso).toLocaleString("ar-SA-u-ca-gregory-nu-latn", { timeZone: "Asia/Riyadh", weekday: "long", hour: "numeric", minute: "2-digit" });

/** The passes running for this person: until when, what is left of the fast balance, and a button to use it now. */
export default function MyPasses({ passes }: { passes: UnlimitedUse[] }) {
  return (
    <section className="ul-in ul-mine" aria-label="لامحدودك">
      <h2 className="ul-h2">لامحدودك الشغّال</h2>
      <ul>
        {passes.map((p) => (
          <li key={p.pass + p.until} className="ul-mine-c">
            <div>
              <b dir="ltr">{p.name}{p.quality ? ` · ${p.quality}` : ""}{p.kind === "video" && p.maxSec && p.maxSec > UNLIMITED.maxVideoSec ? ` · ${p.maxSec}s` : ""}</b>
              <span>لامحدود لين {when(p.until)}</span>
              <span className="ul-fast">
                {p.left === 0
                  ? "خلص حد هالـ١٢ ساعة، وأي توليد الحين ينحسب من رصيدك عادي"
                  : p.fastLeft > 0
                    ? `⚡ باقي لك سريع: ${p.fastLeft} ${p.kind === "video" ? "ثانية" : "صورة"}${p.left != null && p.left > p.fastLeft ? ` (وبطيء لين ${p.left} في المجموع)` : ""}`
                    : `السريع خلص، باقي لك ${p.left ?? ""} ${p.kind === "video" ? "ثانية" : "صورة"} بطيء، وحدة ورا وحدة`}
                {p.refill ? ` · يرجع كامل ${when(p.refill)}` : ""}
              </span>
            </div>
            <TryModel id={p.generatorId} name={p.name} settings={settingsOf(p.pass)} className="ul-btn ul-btn-s" />
          </li>
        ))}
      </ul>
      {passes.some((p) => p.kind === "video") && <p className="ul-note">اختر نفس الدقة اللي اشتريتها، وخل الفيديو لين {Math.max(...passes.filter((p) => p.kind === "video").map((p) => p.maxSec ?? UNLIMITED.maxVideoSec)).toLocaleString("ar-SA")} ثانية (حد باقتك)، عشان يطلع مجاني.</p>}
    </section>
  );
}
