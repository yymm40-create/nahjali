"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { SoundLine } from "@/lib/film/anime-sound";
import type { HeardWord } from "@/lib/film/sound-montage";
import { fileVoices, heardIn, type FiledVoice } from "@/lib/film/sound-takes";
import { bring, joinToHear, toSend, type Brought } from "./take-sound";

type Post = <T>(body: Record<string, unknown>) => Promise<T>;
export type Send = (blob: Blob, toHear?: boolean) => Promise<string>;

interface Item {
  id: string;
  b: Brought;
  url: string;
}
/** (`hand`: the person chose the line) */
type Filed = Omit<FiledVoice, "by"> & { by: FiledVoice["by"] | "hand" };
const BY: Record<Filed["by"], string> = { hand: "✋ اخترتها بنفسك", words: "✅ سمعها وعرفها", near: "🟡 قريبة منها، تأكد", name: "🟡 من اسم الملف", order: "🟡 بالترتيب، تأكد منها", none: "🔴 ما عرفها، اختر جملتها" };

/** «⬆️ ارفع أصواتك مرة وحدة»: many files made in ElevenLabs at once; each is heard and given to its line, the person checks. */
export default function BringVoices({ lines, post, send, canHear, price, disabled, onStart, onError, onDone }: { lines: SoundLine[]; post: Post; send: Send; canHear: boolean; price: ReactNode; disabled: boolean; onStart: () => void; onError: (e: unknown, again: () => void) => void; onDone: () => Promise<void> }) {
  const [items, setItems] = useState<Item[]>([]);
  const [filed, setFiled] = useState<Filed[]>([]);
  const [step, setStep] = useState("");
  useEffect(() => () => items.forEach((x) => URL.revokeObjectURL(x.url)), [items]);

  async function pick(files: File[]) {
    if (!files.length) return;
    onStart();
    try {
      const all: Brought[] = [];
      for (const [i, file] of files.entries()) {
        setStep(`يقرا ملفاتك… ${i + 1} من ${files.length}`);
        all.push(await bring(file));
      }
      const words = new Map<number, HeardWord[]>();
      if (canHear) {
        setStep("يسمعها ويعرف كل وحدة لأي جملة…");
        for (const g of await joinToHear(all)) {
          const r = await post<{ words: HeardWord[] }>({ action: "hear", path: await send(g.sound, true) });
          for (const f of g.files) words.set(f.i, heardIn(r.words, f.part));
        }
      }
      setItems(all.map((b, i) => ({ id: String(i), b, url: URL.createObjectURL(b.file) })));
      const found = fileVoices(all.map((b, i) => ({ id: String(i), name: b.file.name, lengthMs: b.lengthMs, bits: b.bits, words: words.get(i) ?? null })), lines.map((l, index) => ({ key: l.key, genId: l.scene, genName: l.sceneTitle, index, speaker: l.speaker, line: l.line })));
      // the ones whose line is not known come first, then the script's order
      const at = (f: FiledVoice) => lines.findIndex((l) => l.key === f.key);
      setFiled(found.sort((a, b) => at(a) - at(b)));
    } catch (e) {
      onError(e, () => void pick(files));
    } finally {
      setStep("");
    }
  }
  // (one file a line: choosing a line another file had takes it from it)
  const choose = (i: number, key: string | null) => setFiled(filed.map((y, k) => (k === i ? { ...y, key, by: "hand" } : key && y.key === key ? { ...y, key: null, by: "hand" } : y)));
  async function save() {
    onStart();
    const list = filed.filter((f) => f.key);
    const queue = [...list];
    let done = 0;
    const run = async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        const x = items.find((y) => y.id === f!.file)!;
        await post({ action: "voice_confirm", key: f.key, path: await send(toSend(x.b, f.part)), name: x.b.file.name });
        setStep(`يركّبها على جملها… ${++done} من ${list.length}`);
      }
    };
    setStep(`يركّبها على جملها… 0 من ${list.length}`);
    try {
      await Promise.all([run(), run(), run()]);
      setItems([]);
      setFiled([]);
      await onDone();
    } catch (e) {
      queue.length = 0;
      onError(e, () => void save());
    } finally {
      setStep("");
    }
  }

  const off = disabled || !!step;
  return (
    <div className="space-y-2">
      <label className={`btn btn-ghost min-h-10 px-4 text-sm ${off ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
        {step ? `⏳ ${step}` : <>⬆️ ارفع أصواتك مرة وحدة {price}</>}
        <input type="file" multiple accept="audio/*,.mp3,.wav,.m4a" className="sr-only" disabled={off} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void pick(f); }} />
      </label>
      {filed.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-line bg-white p-3">
          <p className="text-sm font-extrabold">شف كل ملف لأي جملة، وغيّر اللي يحتاج:</p>
          <ul className="space-y-2">
            {filed.map((f, i) => {
              const x = items.find((y) => y.id === f.file);
              if (!x) return null;
              return (
                <li key={`${f.file}-${i}`} className="grid items-center gap-2 rounded-xl border border-line p-2 text-xs sm:grid-cols-[12rem_1fr_auto]">
                  <audio controls preload="none" src={f.part ? `${x.url}#t=${f.part[0] / 1000},${f.part[1] / 1000}` : x.url} className="h-8 w-full" />
                  <select className="field !min-h-9 !px-2 !py-1 !text-xs" aria-label={`جملة ${x.b.file.name}`} value={f.key ?? ""} onChange={(e) => choose(i, e.target.value || null)}>
                    <option value="">لا تستخدمه</option>
                    {lines.map((l) => <option key={l.key} value={l.key}>{l.speaker}: {l.line.slice(0, 70)}</option>)}
                  </select>
                  <span className="font-bold text-muted">
                    {f.by === "hand" && !f.key ? "ما راح ينستخدم" : BY[f.by]}
                    {f.said && (f.by === "none" || f.by === "near") && <small className="block font-bold">سمع: «{f.said.slice(0, 40)}»</small>}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary min-h-10 px-4 text-sm" disabled={off || !filed.some((f) => f.key)} onClick={() => void save()}>✅ ركّبها على جملها</button>
            <button type="button" className="btn btn-ghost min-h-10 px-4 text-sm" disabled={off} onClick={() => { setItems([]); setFiled([]); }}>إلغاء</button>
          </div>
        </div>
      )}
    </div>
  );
}
