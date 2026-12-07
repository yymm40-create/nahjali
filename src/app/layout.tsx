import UiSounds from "@/components/UiSounds";
import SecretGate from "@/components/SecretGate";
import VisitBeacon from "@/components/VisitBeacon";
import Pixels from "@/components/Pixels";
import type { Metadata, Viewport } from "next";
import { Baloo_Bhaijaan_2, Lalezar } from "next/font/google";
import Link from "next/link";
import { headers } from "next/headers";
import Header from "@/components/Header";
import SiteChrome from "@/components/SiteChrome";
import NavFeedback from "@/components/NavFeedback";
import NativeAppBridge from "@/components/NativeAppBridge";
import NewVersion from "@/components/NewVersion";
import TopUpSheet from "@/components/TopUpSheet";
import AdminAccessPrompt from "@/components/film/AdminAccessPrompt";
import R2Fallback from "@/components/r2/R2Fallback";
import { NAHJ_ALI_HIDDEN, OWN_CHROME_HEADER, SITE_URL } from "@config/site";
import { THEME_INIT_SCRIPT } from "@/components/ThemeSwitcher";
import "./globals.css";

const body = Baloo_Bhaijaan_2({ variable: "--font-baloo", subsets: ["arabic", "latin"], weight: ["500", "700", "800"] });
const display = Lalezar({ variable: "--font-lalezar", subsets: ["arabic", "latin"], weight: "400" });

export const metadata: Metadata = NAHJ_ALI_HIDDEN
  ? { metadataBase: new URL(SITE_URL), title: { default: "الجواد الذكي | JAWAD AI", template: "%s" }, description: "استوديو عربي لصناعة الصور والفيديو والصوت والتصاميم والأفلام بالذكاء الاصطناعي." }
  : {
      metadataBase: new URL(SITE_URL),
      title: "نهج علي | كتيب عادات طفلك بشخصيته الكرتونية",
      description: "ارفع صورة طفلك، ونحوّلها لشخصية كرتونية تتعلّم الصلاة والقرآن والعادات الطيبة في كتيب ملوّن باسمه، جاهز للطباعة.",
    };

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fff8ea" },
    { media: "(prefers-color-scheme: dark)", color: "#0a1430" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // «الجواد الذكي!» | JAWAD AI has its own identity: none of the site's banner, header or footer is rendered there
  const ownChrome = Boolean((await headers()).get(OWN_CHROME_HEADER));
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning className={`${body.variable} ${display.variable} h-full antialiased`}>
      <head>
        {/* Apply the saved mood before first paint */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <NavFeedback />
        <UiSounds />
        <SecretGate />
        {/* the owner's statistics: which page was opened (a random id on the device, no name) */}
        <VisitBeacon />
        {/* the ad pixels and where the visitor came from (each pixel only when its env var is set) */}
        <Pixels />
        <NativeAppBridge />
        <NewVersion />
        {/* «خلص رصيدك»: a short wallet anywhere opens the sheet to pay just what it needs, or a package */}
        <TopUpSheet />
        {/* «اسمح للأدمن بالدخول على مشروعك»: a request waiting for this person's answer, on any page */}
        <AdminAccessPrompt />
        {/* a file R2's domain cannot reach on this network is loaded through the site's own domain */}
        <R2Fallback />
        <SiteChrome
          top={
            ownChrome ? null : (
              <>
                <div role="status" className="bg-gold px-4 py-2 text-center text-sm font-extrabold text-on-gold">
                  🚧 الموقع تحت التجربة، وسيتم تطويره قريبًا إن شاء الله
                </div>
                <Header />
              </>
            )
          }
          bottom={
            ownChrome ? null : (
              <footer className="mx-auto flex w-full max-w-xl flex-col items-center gap-2 px-4 py-8 text-sm font-bold text-muted">
                <div className="flex gap-6">
                  <Link href="/privacy" className="hover:text-ink">سياسة الخصوصية</Link>
                  <Link href="/terms" className="hover:text-ink">الشروط والأحكام</Link>
                  <Link href="/refund" className="hover:text-ink">الاسترجاع والاستبدال</Link>
                </div>
                <p>{NAHJ_ALI_HIDDEN ? "الجواد الذكي" : "نهج علي"} © ٢٠٢٦</p>
              </footer>
            )
          }
        >
          {children}
        </SiteChrome>
      </body>
    </html>
  );
}
