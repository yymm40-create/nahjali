"use client";

// «نرجستي والبيت المهدوي» (named «نرجستي وبيتي» at first): the home's card with what the habits the person CHOSE build, a weekly narcissus and a 30-day house with its garden.
// One tap on either opens it large, with its steps and its rules. The rules are in engine/growth.ts, the pictures and names in
// config/mahdi-growth.ts; the choice is made here and kept on the account (lib/mahdi/growth-pick.ts). Never a word of blame: a missed day is «عطشانة» or «البناء واقف», and one habit brings it back.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { HOUSE_NEWS, houseImage, PLANT_NAMES, plantImage, plantStage } from "@config/mahdi-growth";
import { growthOf, HOUSE_STEPS, PLANT_STEPS, type Growth, type GrowthDay } from "@/lib/mahdi/engine";
import { bySort, currentVersion, dayProjects, describeGoal, habitStatus } from "@/lib/mahdi/client/derive";
import { mahdiFetch } from "@/lib/mahdi/client/fetch";
import { PICK_MAX, readPicks } from "@/lib/mahdi/growth-pick";
import { fmtNum } from "@/lib/mahdi/i18n";
import type { Habit, Profile } from "@/lib/mahdi/types";
import Icon from "./Icon";
import { useMahdi } from "./Provider";
import Sheet from "./Sheet";

type Kind = "plant" | "house";

const NAME: Record<Kind, string> = { house: "البيت المهدوي", plant: "نرجسة الأسبوع" };

/** The house on the home always carries its name; under it, what today built or what comes next. */
export function houseTile(g: Growth, [title, line]: [string, string]): [string, string] {
  return [NAME.house, g.full ? `اكتمل. ${line}` : g.today === "back" ? `رجع نوره. ${line}` : g.today === "grew" ? `${title}. بكرة نكمّل.` : line];
}

/** The two lines under a picture: where it is, and what comes next. */
export function growthWords(kind: Kind, g: Growth, today: GrowthDay, chosen = true): [string, string] {
  const plant = kind === "plant";
  if (!chosen) return [plant ? PLANT_NAMES[plantStage(g.done)] : NAME.house, plant ? "تكبر من العادة اللي تختارها." : "ينبني من العادة اللي تختارها."];
  if (g.full) return plant ? ["اكتملت نرجسة الأسبوع", "بكرة تبدأ نرجسة جديدة."] : ["اكتمل البيت المهدوي", "بكرة يبدأ بيت جديد."];
  const resting = today === "rest";
  if (g.dry) {
    const title = !plant ? "البناء واقف" : plantStage(g.done) === 6 ? "النرجسة ذبلت شوي" : g.missed > 1 && g.done > 0 ? "رجعت مرحلة" : "نرجستك عطشانة";
    if (resting) return [title, "اليوم راحة، ما ينقص شي."];
    return [title, plant ? "عادتك اليوم ترجّع ماءها." : "ما ضاع شي. عادتك اليوم ترجّع نوره."];
  }
  const title = plant ? PLANT_NAMES[plantStage(g.done)] : HOUSE_NEWS[g.done];
  if (g.today === "back") return plant ? ["رجع ماؤها", "بكرة تكمّل نموها."] : ["رجع نور البيت المهدوي", "بكرة يكمل البناء."];
  if (g.today === "grew") return [title, plant ? "كبرت اليوم. بكرة مرحلة جديدة." : "انبنى اليوم. بكرة نكمّل."];
  if (resting) return [title, "اليوم راحة، ما ينقص شي."];
  return [title, plant ? "كمّل عادتك اليوم وتكبر." : g.done ? "كمّل عادتك اليوم ويكمل البناء." : "كمّل عادتك اليوم ويبدأ البناء."];
}

/** The picture; a new one fades in over the one before it. */
function Picture({ src, alt, dim }: { src: string; alt: string; dim: boolean }) {
  const [pair, setPair] = useState({ now: src, before: src });
  if (pair.now !== src) setPair({ now: src, before: pair.now });
  return (
    <span className="m-grow-pic" data-dim={dim || undefined} style={{ backgroundImage: `url(${pair.before})` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small ready-made webp files, two on the screen */}
      <img key={src} src={src} alt={alt} width={720} height={720} decoding="async" />
    </span>
  );
}

function useGrowth() {
  const { timeline, items, allHabits, state } = useMahdi();
  const { today, snap } = state;
  const picks = useMemo(() => readPicks(snap.profile.homeWidgets), [snap.profile.homeWidgets]);
  const all = useMemo(() => growthOf(timeline, items, picks), [timeline, items, picks]);
  // in the order of the projects, as on the home; the challenges last
  const active = useMemo(() => {
    const place = new Map(dayProjects(snap).map((p, i) => [p.id, i]));
    const at = (h: Habit) => place.get(h.projectId) ?? place.size;
    return allHabits.filter((h) => habitStatus(h, today) === "active").sort((a, b) => at(a) - at(b) || bySort(a, b));
  }, [allHabits, snap, today]);
  // a chosen habit that was paused, archived or left no longer builds: with none left, the card asks again
  const ids = picks.at(-1)?.ids ?? [];
  const chosen = active.filter((h) => ids.includes(h.id));
  // a habit of the week or the month can be done on any day: its open days are not days of rest
  const anyDay = !timeline.ctx.excused?.has(today) && chosen.some((h) => ["weekly", "monthly"].includes(currentVersion(h, today)?.freq ?? ""));
  return { ...all, today: all.today === "rest" && anyDay ? ("missed" as const) : all.today, active, chosen };
}

const steps = (k: Kind) => (k === "plant" ? PLANT_STEPS : HOUSE_STEPS);
const image = (k: Kind, g: Growth) => (k === "plant" ? plantImage(g.done, g.dry) : houseImage(g.done));
const countOf = (k: Kind, g: Growth) => (k === "plant" ? `${fmtNum(g.done)} من ${fmtNum(PLANT_STEPS)}` : `${fmtNum(g.done)} من ${fmtNum(HOUSE_STEPS)} يوم`);
const altOf = (k: Kind, g: Growth, title: string) => `${NAME[k]}: ${title}، ${countOf(k, g)}`;

export default function GrowthCard() {
  const all = useGrowth();
  const [open, setOpen] = useState<Kind | "pick" | null>(null);

  // the picture one step ahead is fetched early, so a tap on a habit shows it at once
  const nextPlant = all.plant.full ? null : plantImage(all.plant.done + (all.plant.dry ? 0 : 1), false);
  const nextHouse = all.house.full ? null : houseImage(all.house.done + (all.house.dry ? 0 : 1));
  useEffect(() => {
    for (const src of [nextPlant, nextHouse]) if (src) new Image().src = src;
  }, [nextPlant, nextHouse]);

  const picked = all.chosen.length > 0;
  const shown = open === "house" ? "house" : "plant";
  const g = all[shown];
  const [title, line] = growthWords(shown, g, all.today, picked);
  return (
    <section className="m-card m-widget m-grow" aria-label="نرجستي والبيت المهدوي">
      {(["house", "plant"] as const).map((k) => {
        const words = growthWords(k, all[k], all.today, picked);
        const [head, sub] = k === "house" ? houseTile(all[k], words) : words;
        return (
          <button key={k} type="button" className="m-grow-tile" onClick={() => setOpen(picked ? k : "pick")} aria-haspopup="dialog">
            <Picture src={image(k, all[k])} alt={NAME[k]} dim={k === "house" && all[k].dry} />
            <span className="m-grow-head">{head}</span>
            <span className="m-hint block">{sub}</span>
            <Steps kind={k} g={all[k]} />
          </button>
        );
      })}
      {picked ? (
        <button type="button" className="m-grow-pick" onClick={() => setOpen("pick")} aria-haspopup="dialog">
          <span className="min-w-0 flex-1 truncate">
            <span className="m-muted">تبنيها: </span>
            <span className="font-semibold">{nameOf(all.chosen[0])}</span>
            {all.chosen.length === 2 && <span className="font-semibold"> و{all.chosen[1].name}</span>}
            {all.chosen.length > 2 && <span className="m-num m-muted"> و{fmtNum(all.chosen.length - 1)} غيرها</span>}
          </span>
          <span className="m-gold shrink-0 font-semibold">غيّر</span>
        </button>
      ) : (
        <button type="button" className="m-btn m-btn-primary m-grow-choose" onClick={() => setOpen("pick")} aria-haspopup="dialog">
          اختر العادة اللي تبنيها
        </button>
      )}
      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open === "pick" ? "العادة اللي تبنيها" : NAME[shown]}>
        {open === "pick" ? <Picker habits={all.active} chosen={all.chosen} onDone={() => setOpen(null)} /> : (
        <div className="space-y-4">
          <Picture src={image(shown, g)} alt={altOf(shown, g, title)} dim={shown === "house" && g.dry} />
          <div>
            <p className="text-lg font-semibold">{title}</p>
            <p className="m-muted">{line}</p>
          </div>
          <Steps kind={shown} g={g} />
          {g.finished > 0 && <p className="m-num text-sm font-semibold m-gold">{shown === "plant" ? `نرجسات مكتملة: ${fmtNum(g.finished)}` : `بيوت مكتملة: ${fmtNum(g.finished)}`}</p>}
          <ul className="m-soft space-y-2 p-4 text-sm">
            {(shown === "plant"
              ? ["كل يوم تكمّل فيه عادتك المختارة، تكبر النرجسة مرحلة.", "يوم يفوتك تعطش، وكل يوم زيادة ترجع مرحلة، وما ترجع قبل أول مرحلة.", "أول يوم تكمّلها بعده يرجع ماؤها، واليوم اللي بعده تكمّل نموها."]
              : ["كل يوم تكمّل فيه عادتك المختارة، ينبني جزء من البيت المهدوي وحديقته.", "يوم يفوتك يوقف البناء ويخفت النور، وما ينهدم شي.", "أول يوم تكمّلها بعده يرجع النور، واليوم اللي بعده يكمّل البناء."]
            )
              .concat("يوم العذر ما يأثر، واليوم اللي تقضيه ينحسب لك.")
              .map((x) => (
                <li key={x}>{x}</li>
              ))}
          </ul>
          <button type="button" className="m-btn m-btn-quiet w-full" onClick={() => setOpen("pick")}>
            غيّر العادة اللي تبنيها
          </button>
        </div>
        )}
      </Sheet>
    </section>
  );
}

const nameOf = (h: Habit) => `${h.icon ? `${h.icon} ` : ""}${h.name}`;

/** The person's habits to choose from: one, or a few (then one of them done is enough for the day). */
function Picker({ habits, chosen, onDone }: { habits: Habit[]; chosen: Habit[]; onDone: () => void }) {
  const { state, store, toast } = useMahdi();
  const [on, setOn] = useState<string[]>(() => chosen.map((h) => h.id));
  const [busy, setBusy] = useState(false);
  if (!habits.length)
    return (
      <div className="space-y-4">
        <p className="m-muted">ما عندك عادات الحين. أضف عادتك الأولى، وبعدها اخترها هنا.</p>
        <Link href="/mahdi/habits" className="m-btn m-btn-primary w-full">
          روح لعاداتي
        </Link>
      </div>
    );
  const toggle = (id: string) => setOn((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length < PICK_MAX ? [...l, id] : l));
  const save = async () => {
    setBusy(true);
    try {
      const ids = habits.filter((h) => on.includes(h.id)).map((h) => h.id);
      const { profile } = await mahdiFetch<{ profile: Profile }>("/api/mahdi/profile", { method: "PATCH", json: { growthPick: ids } });
      if (!readPicks(profile.homeWidgets).length) throw new Error("ما انحفظ اختيارك، جرّب بعد شوي.");
      store.setProfile(profile);
      toast("انحفظ اختيارك ✓");
      onDone();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <p className="m-muted text-sm leading-relaxed">بس اللي تختاره هنا يكبّر نرجستك ويبني البيت المهدوي، وباقي عاداتك تكمّلها مثل ما هي. لو اخترت أكثر من عادة، تكفيك وحدة منها في اليوم.</p>
      <ul className="space-y-2">
        {habits.map((h) => {
          const v = currentVersion(h, state.today);
          const picked = on.includes(h.id);
          return (
            <li key={h.id}>
              <button type="button" className="m-option flex w-full items-center gap-3 p-3 text-start" aria-pressed={picked} disabled={!picked && on.length >= PICK_MAX} onClick={() => toggle(h.id)}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{nameOf(h)}</span>
                  {v && <span className="m-num m-hint block">{describeGoal(v, state.snap.profile.weekStart)}</span>}
                </span>
                <span className="m-gold w-5 shrink-0">{picked && <Icon name="check" size={20} />}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {chosen.length > 0 && <p className="m-hint">لو غيّرت، يبدأ اختيارك الجديد من اليوم، واللي بنيته قبل يبقى.</p>}
      <div className="m-grow-save">
        <button type="button" className="m-btn m-btn-primary w-full" onClick={save} disabled={busy || !habits.some((h) => on.includes(h.id))}>
          احفظ اختياري
        </button>
      </div>
    </div>
  );
}

function Steps({ kind, g }: { kind: Kind; g: Growth }) {
  return (
    <span className="m-grow-steps">
      <span className="m-bar block flex-1" aria-hidden="true">
        <span className="block" style={{ width: `${(g.done / steps(kind)) * 100}%` }} />
      </span>
      <span className="m-num m-hint">{countOf(kind, g)}</span>
    </span>
  );
}
