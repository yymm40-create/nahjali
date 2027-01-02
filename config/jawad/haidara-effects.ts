// «مؤثرات حيدرة»: a ready video in, a sound effect on each of its moments out. Free, in «حيدرة كت» and on the connector.
// The limits and every word the person reads. Shared by the pages and the server. Pure.
//
// The owner's rule for this feature (2 January 2027: «على طول يولد، ومانذكر له … كله حيدرة»): nothing in it names who
// makes the sounds or who reads the frames — it is «حيدرة» all along (tests/jawad/haidara-effects.test.ts reads every
// text here for it).

export const FX = {
  /** the longest part of a video read in one go (ms): a longer clip is cut first */
  maxMs: 180_000,
  minMs: 500,
  /** the clip is read in windows of this long (ms), each looked at on its own */
  windowMs: 24_000,
  /** frames of a window, and of one contact sheet (4 across, 3 down) */
  tiles: 96,
  perSheet: 12,
  /** one moment looked at closely: eight frames around it, this far apart (ms) */
  closeTiles: 8,
  closeStep: 66,
  /** moments on one close-up sheet, one a row */
  closeRows: 8,
  /** moments in one window, and the seconds of sound made for it */
  momentsPerWindow: 24,
  secondsPerWindow: 60,
  minSec: 0.5,
  maxSec: 10,
  /** the sound of the place, made to go round and round */
  placeMaxSec: 20,
  /** effects made at the same time */
  parallel: 3,
} as const;

export const FX_TRACK_NAME = "مؤثرات حيدرة";

/** Every word of the feature the person may read. */
export const FX_TEXT = {
  button: "مؤثرات حيدرة",
  hint: "حيدرة يشوف المقطع ويركب على كل لحظة صوتها. مجانية، وصوت المقطع الأصلي ما ينلمس.",
  redo: "أعد هذا المؤثر",
  redoHint: "يصنعه حيدرة من جديد في نفس مكانه. مجاني.",
  looking: "حيدرة يشوف المقطع…",
  checking: "حيدرة يتأكد من وقت كل لحظة…",
  making: (done: number, all: number) => `حيدرة يركب المؤثرات… (${done}/${all})`,
  redoing: "حيدرة يعيد المؤثر…",
  mixing: "حيدرة يركب الصوت على الفيديو…",
  laid: (n: number) => (n === 1 ? "حيدرة ركب مؤثر واحد." : n === 2 ? "حيدرة ركب مؤثرين." : `حيدرة ركب ${n} مؤثرات.`),
  someFailed: (n: number) => `${n === 1 ? "مؤثر واحد ما ضبط" : n === 2 ? "مؤثرين ما ضبطوا" : `${n} مؤثرات ما ضبطت`}. اضغط «أعد اللي ما ضبط».`,
  retry: "أعد اللي ما ضبط",
  redone: "حيدرة بدّل المؤثر.",
  nothing: "حيدرة ما لقى في المقطع لحظة يحتاج لها صوت.",
  busy: "حيدرة يشتغل على مؤثرات هذا المقطع الحين؛ انتظره يخلص.",
  pickVideo: "اختر مقطع فيديو أول.",
  long: "المقطع أطول من ٣ دقايق. قص منه الجزء اللي تبي له مؤثرات وجرب.",
  short: "المقطع قصير مرة.",
  cantSee: "حيدرة ما قدر يشوف المقطع الحين؛ جرب مرة ثانية.",
  cantMake: "هذا المؤثر ما ضبط؛ جربه مرة ثانية.",
  cantMix: "ما قدرنا نركب الصوت على الفيديو الحين؛ جرب مرة ثانية.",
  closed: "مؤثرات حيدرة مو متاحة الحين.",
  gone: "المقطع أو المؤثر ما عاد موجود.",
  notOurs: "اختر مؤثر من «مؤثرات حيدرة».",
  cost: "مؤثرات حيدرة (مجانية للمستخدم)",
} as const;

/** One moment and its sound: where it happens (ms from the start of the part that was read). */
export interface FxMoment {
  at: number;
  /** a hit lands at one instant; a move lasts; the place is heard all along until `until` */
  kind: "hit" | "move" | "place";
  until?: number;
  seconds: number;
  /** what is heard, for the one who makes it (never shown) */
  sound: string;
  /** a short Arabic name, as the clip is called */
  name: string;
  volume: number;
}
