"use client";

import { useSyncExternalStore } from "react";

// Inside Instagram's, Facebook's, TikTok's or Snapchat's own browser Google refuses its sign-in (disallowed_useragent):
// the course's and the reels' links open there. A short line tells the person how to open the page in their browser,
// and that the e-mail sign-in works where they are.
const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|TikTok|BytedanceWebview|Snapchat|Line\//i;

const noop = () => () => {};

export default function InAppBrowserNote({ emailOn }: { emailOn: boolean }) {
  // the browser never changes under the page: read once on the client, nothing on the server
  const inApp = useSyncExternalStore(noop, () => IN_APP.test(navigator.userAgent), () => false);
  if (!inApp) return null;
  return (
    <p className="rounded-2xl border-2 border-jw-accent/40 bg-jw-accent/10 p-3 text-sm font-bold" role="note">
      📲 فاتح الصفحة من داخل التطبيق؟ لو ما اشتغل دخول جوجل، اضغط ⋯ فوق واختر «افتح في المتصفح»
      {emailOn ? "، أو ادخل بإيميلك تحت." : "."}
    </p>
  );
}
