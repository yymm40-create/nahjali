// «نرجستي وبيتي» (the home's card): its first day, its pictures and its words. The rules are in src/lib/mahdi/engine/growth.ts.
import type { ISODate } from "@/lib/mahdi/engine/dates";

/** The first day that counts, the same for everyone: SET IT TO THE DAY IT GOES LIVE. */
export const GROWTH_FROM: ISODate = "2026-12-28";

const DIR = "/mahdi/growth";

export const PLANT_NAMES = ["بصلة", "جذور", "أوراق قصيرة", "أوراق طويلة", "برعم", "نصف تفتّح", "نرجسة متفتحة"] as const;
/** Seven pictures for 0 … 7 steps: the open flower comes with the sixth and is completed by the seventh. */
export const plantStage = (done: number) => Math.min(done, PLANT_NAMES.length - 1);
export const plantImage = (done: number, dry: boolean) => `${DIR}/plant-${plantStage(done)}${dry ? "-dry" : ""}.webp`;

/** What each day added to the house and its garden (0 = the empty plot). */
export const HOUSE_NEWS = [
  "الأرض تنتظر أول عادة",
  "انغرست الأوتاد",
  "انشدّ الخيط وبان مكان البيت",
  "انصبّ الأساس وتحددت الحديقة",
  "وصل حجر الجدران",
  "طلعت أول نبتات النرجس",
  "الحجر جاهز فوق الأساس",
  "ارتفعت أول الجدران",
  "كبرت نبتات النرجس",
  "طلعت نبتات الحوض الثاني",
  "اكتملت الجدران",
  "طالت أوراق النرجس",
  "زادت نبتات الحوض الثاني",
  "تركّب السقف",
  "انرصف طريق الباب",
  "ترتّب حوض النرجس",
  "صار الجدار الجانبي أملس",
  "صارت الجدران كلها ملساء",
  "انزرعت السروة",
  "انزرعت شجرة البرتقال",
  "تركّب الباب والشبابيك",
  "طلعت براعم النرجس",
  "كبرت شجرة البرتقال",
  "تركّبت درف الشبابيك",
  "تفتّحت أول نرجستين",
  "كبرت الشجيرات",
  "زهّرت شجرة البرتقال",
  "تعلّق الفانوس",
  "تفتّح النرجس كله",
  "طلع البرتقال",
  "تنوّر الفانوس واكتمل البيت",
] as const;
export const houseImage = (done: number) => `${DIR}/house-${String(done).padStart(2, "0")}.webp`;
