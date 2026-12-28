"use client";

// «نرجستي وبيتي»: the home's card with what the person's days build, a weekly narcissus and a 30-day house with its garden.
// One tap on either opens it large, with its steps and its rules. The rules are in engine/growth.ts, the pictures and names in
// config/mahdi-growth.ts. Never a word of blame: a missed day is «عطشانة» or «البناء واقف», and one habit brings it back.

import { useEffect, useMemo, useState } from "react";
import { GROWTH_FROM, HOUSE_NEWS, houseImage, PLANT_NAMES, plantImage, plantStage } from "@config/mahdi-growth";
import { growthOf, HOUSE_STEPS, PLANT_STEPS, type Growth, type GrowthDay } from "@/lib/mahdi/engine";
import { fmtNum } from "@/lib/mahdi/i18n";
import { useMahdi } from "./Provider";
import Sheet from "./Sheet";

type Kind = "plant" | "house";

/** The two lines under a picture: where it is, and what comes next. */
export function growthWords(kind: Kind, g: Growth, today: GrowthDay): [string, string] {
  const plant = kind === "plant";
  if (g.full) return plant ? ["اكتملت نرجسة الأسبوع", "بكرة تبدأ نرجسة جديدة."] : ["اكتمل البيت", "بكرة يبدأ بيت جديد."];
  const resting = today === "rest";
  if (g.dry) {
    const title = !plant ? "البناء واقف" : plantStage(g.done) === 6 ? "النرجسة ذبلت شوي" : g.missed > 1 && g.done > 0 ? "رجعت مرحلة" : "نبتتك عطشانة";
    if (resting) return [title, "اليوم راحة، ما ينقص شي."];
    return [title, plant ? "عادة وحدة اليوم ترجّع ماءها." : "ما ضاع شي. عادة وحدة ترجّع نوره."];
  }
  const title = plant ? PLANT_NAMES[plantStage(g.done)] : HOUSE_NEWS[g.done];
  if (g.today === "back") return plant ? ["رجع ماؤها", "بكرة تكمّل نموها."] : ["رجع نور البيت", "بكرة يكمل البناء."];
  if (g.today === "grew") return [title, plant ? "كبرت اليوم. بكرة مرحلة جديدة." : "انبنى اليوم. بكرة نكمّل."];
  if (resting) return [title, "اليوم راحة، ما ينقص شي."];
  return [title, plant ? "عادة وحدة اليوم وتكبر." : g.done ? "عادة وحدة اليوم ويكمل البناء." : "عادة وحدة ويبدأ البناء."];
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
  const { timeline, items } = useMahdi();
  return useMemo(() => growthOf(timeline, items, GROWTH_FROM), [timeline, items]);
}

const steps = (k: Kind) => (k === "plant" ? PLANT_STEPS : HOUSE_STEPS);
const image = (k: Kind, g: Growth) => (k === "plant" ? plantImage(g.done, g.dry) : houseImage(g.done));
const countOf = (k: Kind, g: Growth) => (k === "plant" ? `${fmtNum(g.done)} من ${fmtNum(PLANT_STEPS)}` : `${fmtNum(g.done)} من ${fmtNum(HOUSE_STEPS)} يوم`);
const NAME: Record<Kind, string> = { house: "بيت الشهر", plant: "نرجسة الأسبوع" };
const altOf = (k: Kind, g: Growth, title: string) => `${NAME[k]}: ${title}، ${countOf(k, g)}`;

export default function GrowthCard() {
  const all = useGrowth();
  const [open, setOpen] = useState<Kind | null>(null);

  // the picture one step ahead is fetched early, so a tap on a habit shows it at once
  const nextPlant = all.plant.full ? null : plantImage(all.plant.done + (all.plant.dry ? 0 : 1), false);
  const nextHouse = all.house.full ? null : houseImage(all.house.done + (all.house.dry ? 0 : 1));
  useEffect(() => {
    for (const src of [nextPlant, nextHouse]) if (src) new Image().src = src;
  }, [nextPlant, nextHouse]);

  const shown = open ?? "plant";
  const g = all[shown];
  const [title, line] = growthWords(shown, g, all.today);
  return (
    <section className="m-card m-widget m-grow" aria-label="نرجستي وبيتي">
      {(["house", "plant"] as const).map((k) => {
        const [head, sub] = growthWords(k, all[k], all.today);
        return (
          <button key={k} type="button" className="m-grow-tile" onClick={() => setOpen(k)} aria-haspopup="dialog">
            <Picture src={image(k, all[k])} alt={NAME[k]} dim={k === "house" && all[k].dry} />
            <span className="m-grow-head">{head}</span>
            <span className="m-hint block">{sub}</span>
            <Steps kind={k} g={all[k]} />
          </button>
        );
      })}
      <Sheet open={open !== null} onClose={() => setOpen(null)} title={NAME[shown]}>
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
              ? ["كل يوم تكمّل فيه عادة وحدة أو أكثر، تكبر النرجسة مرحلة.", "يوم يفوتك تعطش، وكل يوم زيادة ترجع مرحلة، وما ترجع قبل البصلة.", "أول عادة بعدها ترجّع ماءها، والعادة اللي بعدها تكمّل نموها."]
              : ["كل يوم تكمّل فيه عادة وحدة أو أكثر، ينبني جزء من البيت وحديقته.", "يوم يفوتك يوقف البناء ويخفت النور، وما ينهدم شي.", "أول عادة بعدها ترجّع النور، والعادة اللي بعدها تكمّل البناء."]
            )
              .concat("يوم العذر ما يأثر، واليوم اللي تقضيه ينحسب لك.")
              .map((x) => (
                <li key={x}>{x}</li>
              ))}
          </ul>
        </div>
      </Sheet>
    </section>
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
