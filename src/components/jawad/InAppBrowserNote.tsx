"use client";

import { useInApp } from "@/lib/in-app";

// Inside Instagram's, Facebook's, TikTok's or Snapchat's own browser Google refuses its sign-in: a short line tells the
// person how to open the page in their browser, and that the e-mail sign-in works where they are.

export default function InAppBrowserNote({ emailOn }: { emailOn: boolean }) {
  const inApp = useInApp();
  if (!inApp) return null;
  return (
    <p className="rounded-2xl border-2 border-jw-accent/40 bg-jw-accent/10 p-3 text-sm font-bold" role="note">
      📲 فاتح الصفحة من داخل التطبيق؟ لو ما اشتغل دخول جوجل، اضغط ⋯ فوق واختر «افتح في المتصفح»
      {emailOn ? "، أو ادخل بإيميلك تحت." : "."}
    </p>
  );
}
