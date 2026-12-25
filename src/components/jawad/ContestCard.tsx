import Link from "next/link";
import { contestSettings } from "@/lib/contest/server";
import { CONTEST, contestPhase } from "@config/contest";
import ContestCountdown from "./ContestCountdown";

/** The contest on the signed-in home, only while the owner has it open and its end has not come (nothing at all otherwise). */
export default async function ContestCard() {
  const s = await contestSettings().catch(() => null);
  const phase = s ? contestPhase(s) : "closed";
  if (!s || (phase !== "soon" && phase !== "running")) return null;
  return (
    <section className="hm-sec" aria-label={s.title}>
      <div className="ld-in">
        <div className="hm-packs">
          <div>
            <b>🏆 {s.title}</b>
            <span className="block">🎁 {s.prize}</span>
            <span className="block">
              <ContestCountdown key={phase} to={phase === "soon" ? s.startsAt! : s.endsAt!} label={phase === "soon" ? "تبدأ بعد" : "باقي"} />
            </span>
          </div>
          <Link href={CONTEST.path} className="ld-cta">{phase === "soon" ? "شوف الشروط ←" : "شارك الحين ←"}</Link>
        </div>
      </div>
    </section>
  );
}
