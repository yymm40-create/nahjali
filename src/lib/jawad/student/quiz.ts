// «الطالب الذكي» · «اختبرني» in the conversation: the questions checked after صادق wrote them, answers read however the
// student gives them (pressed, typed «١ أ، ٢ صح»), and the choices marked by the site itself — free, and never a guess of
// the model. Pure: shared by the server, the page and the tests.

import { asciiDigits, plain, type TalkCheck } from "@config/jawad/student-talk";
import type { Question } from "./model";

export const LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"] as const;
const LATIN = ["a", "b", "c", "d", "e", "f"];
const TRUE = ["صح", "صحيح", "صحيحه", "نعم", "true", "right"];
const FALSE = ["خطا", "غلط", "خاطي", "خاطيه", "لا", "false", "wrong"];

export const isChoice = (q: Pick<Question, "type">) => q.type === "mcq" || q.type === "tf";

/** The option a short answer names: its letter, its number, or its words. Null when it names none. */
export function optionOf(q: Pick<Question, "type" | "options">, answer: string): string | null {
  const raw = plain(answer);
  if (!raw || !q.options.length) return null;
  const same = q.options.find((o) => plain(o) === raw);
  if (same) return same;
  if (q.type === "tf") {
    const i = TRUE.includes(raw) ? 0 : FALSE.includes(raw) ? 1 : -1;
    return i >= 0 ? (q.options[i] ?? null) : null;
  }
  const letters = LETTERS.map((l) => plain(l.replace("ـ", "")));
  const letter = raw.replace(/^(?:ال)?(?:خيار|اختيار|جواب|حرف)\s*/, "");
  const at = letters.indexOf(letter) >= 0 ? letters.indexOf(letter) : LATIN.indexOf(letter) >= 0 ? LATIN.indexOf(letter) : /^[1-6]$/.test(letter) ? Number(letter) - 1 : -1;
  if (at >= 0) return q.options[at] ?? null;
  // «أ) التمثيل الضوئي», or the option's words inside a longer answer
  const lead = raw.match(/^(\S)\s+(.+)$/);
  if (lead) {
    const o = q.options.find((x) => plain(x) === lead[2]);
    if (o) return o;
  }
  const inside = q.options.filter((o) => plain(o).length > 2 && ` ${raw} `.includes(` ${plain(o)} `));
  return inside.length === 1 ? inside[0] : null;
}

/** The questions as they can be answered here: a choice has its right answer among its options, or it is dropped. */
export function cleanQuestions(list: Question[], max: number, english = false): Question[] {
  const out: Question[] = [];
  for (const q of list ?? []) {
    const question = String(q?.question ?? "").trim();
    if (!question || out.some((x) => plain(x.question) === plain(question))) continue;
    const base = { question, explanation: String(q.explanation ?? "").trim(), segments: [], topic: String(q.topic ?? "").trim().slice(0, 60) };
    let options = (q.options ?? []).map((o) => String(o).trim()).filter(Boolean);
    let answer = String(q.answer ?? "").trim();
    if (q.type === "tf") {
      options = english ? ["True", "False"] : ["صح", "خطأ"];
      const right = optionOf({ type: "tf", options }, answer);
      if (!right) continue;
      answer = right;
    } else if (q.type === "mcq") {
      options = [...new Set(options.map((o) => o.replace(/^\s*(?:[أابجدهـa-eA-E1-5])\s*[).:\-–]\s*/, "").trim()))].slice(0, 5);
      const right = options.length >= 2 ? optionOf({ type: "mcq", options }, answer.replace(/^\s*(?:[أابجدهـa-eA-E1-5])\s*[).:\-–]\s*(?=\S)/, "")) ?? optionOf({ type: "mcq", options }, answer) : null;
      if (!right) continue;
      answer = right;
    } else {
      options = [];
      if (!answer) continue;
    }
    out.push({ ...base, type: q.type === "tf" || q.type === "mcq" ? q.type : "short", options, answer });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * A solution typed as numbers with their answers («١ أ، ٢ صح، ٣- ب»), as { "0": option… }. Empty when the message is not
 * one (a sentence with a number in it is talk, not a solution).
 */
export function readAnswers(text: string, questions: Question[]): Record<string, string> {
  const t = asciiDigits(text).replace(/[،,;؛|\n]+/g, " ; ");
  const out: Record<string, string> = {};
  const parts = [...t.matchAll(/(?:^|[\s;(])(?:س|سؤال|السؤال|q)?\s*(\d{1,2})\s*[).:\-–=/]*\s*([^\d;]+?)(?=\s*(?:;|$|(?:س|سؤال|السؤال|q)?\s*\d{1,2}\s*[).:\-–=/]*\s*\S))/gi)];
  let words = 0;
  for (const m of parts) {
    const q = questions[Number(m[1]) - 1];
    if (!q) continue;
    if (isChoice(q)) {
      const o = optionOf(q, m[2]);
      if (!o) continue;
      out[String(Number(m[1]) - 1)] = o;
    } else out[String(Number(m[1]) - 1)] = m[2].trim();
    words += m[2].trim().split(/\s+/).length + 1;
  }
  const n = Object.keys(out).length;
  const all = t.replace(/;/g, " ").trim().split(/\s+/).filter(Boolean).length;
  // most of the message must be the answers themselves, and one lone pair only when the test is that short
  return n >= Math.min(2, questions.length) && words >= all * 0.7 ? out : {};
}

type Item = TalkCheck["items"][number];

/** The choices marked (right, wrong, or not answered), each with why the right answer is right; written ones are left out. */
export function markChoices(questions: Question[], answers: Record<string, string>): Item[] {
  return questions.flatMap((q, i) => {
    const yours = String(answers[String(i)] ?? "").trim();
    if (!isChoice(q) && yours) return [];
    const picked = isChoice(q) ? optionOf(q, yours) : null;
    return [{ n: i + 1, question: q.question, yours: picked ?? yours, mark: picked === q.answer ? ("right" as const) : ("wrong" as const), correct: q.answer, why: q.explanation }];
  });
}

/** The model's marks of a solution, with every choice question of a known test marked by the site instead. */
export function trustMarks(items: Item[], questions: Question[]): Item[] {
  return items.map((it) => {
    const q = questions[it.n - 1];
    if (!q || !isChoice(q)) return it;
    const picked = optionOf(q, it.yours);
    if (!picked) return it;
    return { ...it, question: q.question, yours: picked, mark: picked === q.answer ? "right" : "wrong", correct: q.answer, why: it.why || q.explanation };
  });
}

export const percentOf = (items: Item[]) => (items.length ? Math.round((items.reduce((s, x) => s + (x.mark === "right" ? 1 : x.mark === "partly" ? 0.5 : 0), 0) / items.length) * 100) : 0);

/** The marks as one correction: a topic with every answer right is strong, one with a miss is weak. */
export function checkOf(items: Item[], questions: Question[], said: { strong?: string[]; weak?: string[] } = {}): TalkCheck {
  const topics = new Map<string, boolean>();
  for (const it of items) {
    const t = questions[it.n - 1]?.topic?.trim();
    if (t) topics.set(t, (topics.get(t) ?? true) && it.mark === "right");
  }
  const by = (right: boolean) => [...topics].filter(([, r]) => r === right).map(([t]) => t);
  const list = (xs?: string[]) => [...new Set((xs ?? []).map((x) => String(x).trim()).filter(Boolean))].slice(0, 6);
  return {
    percent: percentOf(items),
    items: [...items].sort((a, b) => a.n - b.n),
    strong: topics.size ? by(true).slice(0, 6) : list(said.strong),
    weak: topics.size ? by(false).slice(0, 6) : list(said.weak),
  };
}
