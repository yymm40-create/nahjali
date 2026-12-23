"use client";

import { useSyncExternalStore } from "react";

// Inside Instagram's, Facebook's, TikTok's or Snapchat's own browser Google refuses its sign-in (disallowed_useragent):
// the course's and the reels' links open there.
export const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|TikTok|BytedanceWebview|Snapchat|Line\//i;

const noop = () => () => {};

/** Is the page open inside an app's own browser? (It never changes under the page: read once on the client, nothing on the server.) */
export const useInApp = () => useSyncExternalStore(noop, () => IN_APP.test(navigator.userAgent), () => false);

/**
 * A link that leaves the app's browser for the phone's own: Android's «intent» link opens the default browser, and
 * iPhone's «x-safari-https» opens Safari. An app that ignores them leaves the page as it is (the page says how by hand).
 */
export function outsideLink(url: string, userAgent: string) {
  const u = new URL(url);
  if (/Android/i.test(userAgent)) return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(":", "")};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
  return `x-safari-${url}`;
}
