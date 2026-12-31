import Coined from "@/components/Coined";
import type { Quote } from "@/lib/film/course-quote";
import { coinStr } from "@config/coins";

// «سعر الدورة» on the studio's buttons (config/course-price.ts): the price before it is paid, only for who has it.

/** On the button itself: what pressing it takes. */
export function PriceOn({ quote }: { quote: Quote | null }) {
  return quote?.total ? <> · <Coined text={coinStr(quote.total)} size={15} /></> : null;
}

const whose = (n: number) => (n === 1 ? "سعر الفيديو بكود الدورة" : n === 2 ? "سعر الفيديوهين مع بعض بكود الدورة" : `سعر ${n.toLocaleString("ar-SA")} ${n > 10 ? "فيديو" : "فيديوهات"} مع بعض بكود الدورة`);

/** Under the button: what that price is, and what is counted apart (`writes`: the director's replies are paid now). `free`: an open account. */
export function PriceLine({ quote, writes, free = false }: { quote: Quote | null; writes: boolean; free?: boolean }) {
  if (!quote?.total) return null;
  return (
    <p className="text-xs font-bold leading-6 text-muted" data-course-price>
      🏷️ {whose(quote.videos)}
      {free ? "، وحسابك مفتوح فما ينخصم منك شي." : quote.less ? "، وينخصم أقل منه لأن فيديو تجربتك المجاني واحد منها." : quote.pass ? ". باقتك تغطي هذا المولّد: مجاني لين يخلص رصيدها، وبعده بهذا السعر." : "، وهو اللي ينخصم من رصيدك."}
      {writes && !free && " إذا كتب المخرج برومبت جديد، ينحسب بروحه."}
    </p>
  );
}
