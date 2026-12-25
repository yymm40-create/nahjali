// «الجواد» and «لأجل المهدي» share one domain, one visits table and one accounts list, so the statistics page counted
// them as one (the owner, 25 December 2026: «افصل اللي يدخلون للجواد»). A visit belongs to the site its path is under;
// a new account belongs to the site its signed-in visits were on. Pure: the page and the tests alike.

export type SiteId = "jawad" | "mahdi";
export const SITE_NAMES: Record<SiteId, string> = { jawad: "الجواد الذكي", mahdi: "لأجل المهدي" };

/** Which site a path is under: everything of «لأجل المهدي» lives under /mahdi; the rest is الجواد. */
export const siteOfPath = (path: string): SiteId => (/^\/mahdi(\/|$|\?)/.test(path) ? "mahdi" : "jawad");

export interface SiteCount {
  /** people who opened a page of this site */
  visitors: number;
  /** of them, signed in */
  signed: number;
  /** page openings */
  views: number;
  /** accounts made in the range whose signed-in visits were on this site (one that used both is counted in both) */
  newUsers: number;
  /** people who opened this site's sign-in or sign-up page */
  loginVisitors: number;
}

export interface SiteSplit {
  jawad: SiteCount;
  mahdi: SiteCount;
  /** people who opened pages of both */
  both: number;
  /** new accounts with no signed-in visit in the range: their site is not known */
  newUnknown: number;
}

const LOGIN: Record<SiteId, RegExp> = { jawad: /^\/(jawad-ai\/login|login|auth)(\/|$)/, mahdi: /^\/mahdi\/(login|signup)(\/|$)/ };

export function splitSites(visits: readonly { visitor: string; user_id: string | null; path: string }[], newUserIds: readonly string[]): SiteSplit {
  const who: Record<SiteId, Set<string>> = { jawad: new Set(), mahdi: new Set() };
  const signed: Record<SiteId, Set<string>> = { jawad: new Set(), mahdi: new Set() };
  const login: Record<SiteId, Set<string>> = { jawad: new Set(), mahdi: new Set() };
  const views: Record<SiteId, number> = { jawad: 0, mahdi: 0 };
  for (const v of visits) {
    const s = siteOfPath(v.path);
    views[s]++;
    who[s].add(v.visitor);
    if (v.user_id) signed[s].add(v.user_id);
    if (LOGIN[s].test(v.path)) login[s].add(v.visitor);
  }
  const fresh = new Set(newUserIds);
  const count = (s: SiteId): SiteCount => ({
    visitors: who[s].size,
    signed: signed[s].size,
    views: views[s],
    newUsers: [...signed[s]].filter((id) => fresh.has(id)).length,
    loginVisitors: login[s].size,
  });
  let both = 0;
  for (const x of who.jawad) if (who.mahdi.has(x)) both++;
  return { jawad: count("jawad"), mahdi: count("mahdi"), both, newUnknown: newUserIds.filter((id) => !signed.jawad.has(id) && !signed.mahdi.has(id)).length };
}
