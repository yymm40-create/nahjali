"use client";

// Small shared pieces of «الأشهر الثلاثة».

import Link from "next/link";
import Icon, { type IconName } from "@/components/mahdi/Icon";
import type { ItemKind } from "@/lib/mahdi/months/catalog";

export const KIND_ICON: Record<ItemKind, IconName> = {
  dua: "hands",
  dhikr: "beads",
  istighfar: "beads",
  salat: "mat",
  sawm: "crescent",
  ziyara: "dome",
  ghusl: "drop",
  sadaqa: "heart",
  info: "info",
};

export function KindIcon({ kind }: { kind: ItemKind }) {
  return (
    <span className="mo-row-ic" aria-hidden="true">
      <Icon name={KIND_ICON[kind]} size={20} />
    </span>
  );
}

/** A tap-to-tick circle. */
export function Tick({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button type="button" className="mo-tick" aria-pressed={on} aria-label={on ? `${label}: تمّ (اضغط للتراجع)` : `${label}: علّمه تمّ`} onClick={onToggle}>
      <Icon name="check" size={20} strokeWidth={2.6} />
    </button>
  );
}

export const vibrate = (ms = 12) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
};

/** «في عاداتك ✓»: the deed has a habit in «عاداتي» — opens it. */
export function InHabits({ habitId }: { habitId: string | null | undefined }) {
  if (!habitId) return null;
  return (
    <Link href={`/mahdi/habits/${habitId}`} className="m-chip m-chip-success shrink-0 text-xs">
      في عاداتك ✓
    </Link>
  );
}
