// «خطوات موقعنا» on the server: the platform's knowledge of the features the person talks about (kept off the page —
// the knowledge file is large). Pure.

import { JAWAD_KNOWLEDGE } from "@config/jawad/knowledge";
import { featuresIn, type SiteFeature } from "./site-steps";

/** The knowledge lines of a feature: its numbered line and the indented lines under it (bounded). */
export function featureKnowledge(f: SiteFeature, max = 7000): string {
  const lines = JAWAD_KNOWLEDGE.split("\n") as string[];
  const i = lines.findIndex((l) => l.includes(f.section));
  if (i < 0) return "";
  const out = [lines[i]];
  if (/^\d+\. /.test(lines[i])) for (let j = i + 1; j < lines.length && /^\s+-/.test(lines[j]); j++) out.push(lines[j]);
  return out.join("\n").slice(0, max);
}

/** What the plan is told: the real steps of the features the person talks about, and how to show them. */
export function siteStepsText(words: string, shots: { id: string; label: string }[] = []): string {
  const fs = featuresIn(words);
  if (!fs.length) return "";
  return `THE PERSON IS TALKING ABOUT JAWAD AI'S OWN FEATURE${fs.length > 1 ? "S" : ""} (${fs.map((f) => `«${f.ar}»`).join("، ")}). Show THEIR REAL STEPS, in the real order, with the real names of the buttons and robots — never invented steps, never a generic app. The platform's own knowledge of ${fs.length > 1 ? "them" : "it"}:
${fs.map((f) => `<feature name="${f.ar}">\n${featureKnowledge(f)}\n</feature>`).join("\n")}
${shots.length ? `REAL SCREENS of these pages, taken in the person's own account just now (assets the scene draws by id): ${shots.map((s) => `${s.id} = ${s.label}`).join("; ")}. When they say a step, show its screen in a floating LIQUID-GLASS device frame or panel (rounded, rim light, soft shadow), moving in with the word (slide + scale on a spring, a slow parallax drift, a highlight ring or a cursor tap on the button they name) — never a flat full-screen paste, never over their face; their face stays on screen beside or behind it when possible.` : "No screens could be taken: draw each step as a clean glass UI card with the step's real name and robot."}
Pick the steps their words name, at the second they say them — not a list of everything.`;
}
