"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { designOf, type MahdiTheme } from "@config/mahdi";
import { readPlace, type ShrinePlace } from "@/lib/mahdi/shrine-art";
import ShrineArt from "./ShrineArt";
import type { Shrine } from "@/lib/mahdi/types";

interface Look {
  theme: MahdiTheme;
  /** where the drawn shrine shows: the person's choice, or «auto» (the design's own) */
  place: ShrinePlace | "auto";
  setPlace: (p: ShrinePlace | "auto") => void;
  variant: string;
  setVariant: (v: string) => void;
  shrine: Shrine | null;
  setTheme: (t: MahdiTheme) => void;
  setShrine: (s: Shrine | null) => void;
}

const LookContext = createContext<Look | null>(null);

export function useLook() {
  const v = useContext(LookContext);
  if (!v) throw new Error("useLook outside ThemeRoot");
  return v;
}

/**
 * The branch's root element: theme tokens, fonts, and the shrine backdrop.
 * It lives in the branch layout, so the large picture is loaded once and stays while the user moves between pages.
 */
export default function ThemeRoot({
  mourning = null,
  initialTheme,
  initialVariant = "",
  initialShrine,
  initialPlace = "auto",
  fontClass,
  skipLabel,
  children,
}: {
  /** the mourning days (config/mahdi-mourning.ts): black for everyone, the look locked, a condolence line on top */
  mourning?: { line: string; sub: string; look?: "black" | "tiles"; image: string | null; alt: string } | null;
  initialTheme: MahdiTheme;
  initialVariant?: string;
  initialShrine: Shrine | null;
  initialPlace?: string;
  fontClass: string;
  skipLabel: string;
  children: React.ReactNode;
}) {
  const [theme, setThemeState] = useState(initialTheme);
  const [shrine, setShrine] = useState(initialShrine);
  const [variant, setVariant] = useState(initialVariant);
  const [place, setPlace] = useState<ShrinePlace | "auto">(readPlace(initialPlace));
  const locked = Boolean(mourning);
  const setTheme = useCallback((t: MahdiTheme) => {
    // the mourning days: nobody changes the look until they end
    if (locked) return;
    setThemeState(t);
    try {
      localStorage.setItem("mahdi:theme", t);
    } catch {}
  }, [locked]);

  return (
    <LookContext.Provider value={{ theme, variant, setVariant, shrine, setTheme, setShrine, place, setPlace }}>
      <div className={`mahdi-root ${fontClass}`} data-mtheme={theme} data-mlight={designOf(theme).light || undefined} data-mvariant={locked ? undefined : variant || undefined} data-mazaa={locked ? (mourning?.look ?? "black") : undefined} lang="ar" dir="rtl">
        <a href="#m-main" className="m-skip">
          {skipLabel}
        </a>
        <div className="m-backdrop" aria-hidden="true">
          {(() => {
            const design = designOf(theme);
            const where = shownPlace(place, design.place);
            // the shrine drawn in code, in the design's drawing style, standing at the bottom of every page
            if (where === "backdrop") return <ShrineArt shrineId={shrine?.id} style={design.art} className="m-shrine-backdrop" sky />;
            return null;
          })()}
        </div>
        {mourning && (
          <div className="m-azaa" role="note">
            {mourning.image && <img src={mourning.image} alt={mourning.alt} className="m-azaa-dome" />}
            <div className="m-azaa-text">
              <p className="m-azaa-line">{mourning.line}</p>
              <span className="m-azaa-orn" aria-hidden="true" />
              <p className="m-azaa-sub">{mourning.sub}</p>
            </div>
          </div>
        )}
        {children}
      </div>
    </LookContext.Provider>
  );
}

/** Where the shrine shows: the person's choice, else the design's own. */
export const shownPlace = (place: ShrinePlace | "auto", own: ShrinePlace): ShrinePlace => {
  const p = place === "auto" ? own : place;
  return p === "photo" ? "banner" : p;
};
