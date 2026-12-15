/* eslint-disable @next/next/no-img-element */
"use client";

// «المصمم الذكي» · «🎯 قلّد أي تصميم» — the person gives a design they like; it is taken apart into named layers
// (Nano Banana 3), and each layer gets its own few buttons: «شيلها» (free), «غيّر الكلام» (the words again in the same
// typeface), «بدّلها» (what stands there instead). The layers are put back together live, «قبل / بعد» shows the change,
// and the PNG is drawn in the browser. The server: src/lib/designer/imitate.ts; the pure part: config/designer-imitate.ts.

import { useRef, useState } from "react";
import { postJson } from "@/lib/fetch";
import { probeFile, putWithProgress } from "@/components/jawad/studio/upload";
import { ACTIONS, IMITATE, KIND_ICON, actionLabel, isImitateKind, isPartKind, type ImitateAction, type ImitateKind } from "@config/designer-imitate";
import type { DesignView } from "./LayerEditor";

type Open = { layer: string; action: "retext" | "replace" } | null;

/** The layers put together as the page shows them: the background, then each layer that is not hidden, in its place. */
function Stage({ design, before }: { design: DesignView; before: boolean }) {
  const ratio = `${design.width} / ${design.height}`;
  if (before && design.imitateUrl) return <img className="im-stage" style={{ aspectRatio: ratio }} src={design.imitateUrl} alt="التصميم الأصلي" />;
  return (
    <div className="im-stage" style={{ aspectRatio: ratio }} role="img" aria-label="تصميمك">
      {design.artworkUrl && <img src={design.artworkUrl} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />}
      {design.layers.map((l) =>
        l.kind === "image" && l.url && !l.hidden ? (
          <img key={l.id} src={l.url} alt="" style={{ position: "absolute", left: `${l.x}%`, top: `${l.y}%`, width: `${l.w}%`, opacity: l.opacity, transform: `translate(-50%, -50%) rotate(${l.rotate}deg)${l.flip ? " scaleX(-1)" : ""}` }} />
        ) : null,
      )}
    </div>
  );
}

export default function ImitatePanel({ chatId, design, onStarted, onDesign, onClose }: { chatId: string | null; design: DesignView | null; onStarted: (chatId: string, design: DesignView) => void; onDesign: (d: DesignView) => void; onClose: () => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const swapper = useRef<HTMLInputElement>(null);
  const swapFor = useRef<string | null>(null);
  const [busy, setBusy] = useState<"" | "upload" | "split" | "edit" | "save">("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Open>(null);
  const [text, setText] = useState("");
  const [before, setBefore] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [wants, setWants] = useState("");

  // ───── step 1: the design to imitate ─────
  async function choose(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setError("");
    setBusy("upload");
    try {
      const probe = await probeFile(file, "image");
      const signed = await postJson<{ id: string; signedUrl: string }>("/api/jawad/uploads", { kind: probe.kind, mime: probe.mime, bytes: file.size, fileName: file.name });
      await putWithProgress(signed.signedUrl, file, probe.mime, () => {});
      const conf = await postJson<{ upload: { id: string; status: string; error: string | null } }>("/api/jawad/uploads/confirm", { id: signed.id });
      if (conf.upload?.status !== "ready") throw new Error(conf.upload?.error ?? "تعذّر فحص الملف.");
      setBusy("split");
      const r = await postJson<{ chatId: string; design: DesignView }>("/api/designer/imitate", { uploadId: conf.upload.id, wants });
      onStarted(r.chatId, r.design);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر تفكيك التصميم.");
    } finally {
      setBusy("");
      if (picker.current) picker.current.value = "";
    }
  }

  // ───── step 2: a change to one layer ─────
  async function change(layer: string, body: Record<string, unknown>, label: string) {
    if (!chatId) return;
    setError("");
    setBusy("edit");
    setWorking(label);
    try {
      const r = await postJson<{ design: DesignView }>("/api/designer/imitate/edit", { chatId, layer, ...body });
      onDesign(r.design);
      setOpen(null);
      setText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر التعديل.");
    } finally {
      setBusy("");
      setWorking(null);
    }
  }

  // «ضع صورتي»: the person's own picture takes the layer's place
  async function swapWith(files: FileList | null) {
    const file = files?.[0];
    const layer = swapFor.current;
    if (swapper.current) swapper.current.value = "";
    if (!file || !layer || !chatId) return;
    setError("");
    setBusy("upload");
    try {
      const probe = await probeFile(file, "image");
      const signed = await postJson<{ id: string; signedUrl: string }>("/api/jawad/uploads", { kind: probe.kind, mime: probe.mime, bytes: file.size, fileName: file.name });
      await putWithProgress(signed.signedUrl, file, probe.mime, () => {});
      const conf = await postJson<{ upload: { id: string; status: string; error: string | null } }>("/api/jawad/uploads/confirm", { id: signed.id });
      if (conf.upload?.status !== "ready") throw new Error(conf.upload?.error ?? "تعذّر فحص الملف.");
      setBusy("");
      await change(layer, { op: "swap", uploadId: conf.upload.id }, "أحط صورتك مكانها…");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر وضع الصورة.");
      setBusy("");
    }
  }

  // ───── step 3: the PNG ─────
  async function save() {
    if (!design || !chatId) return;
    setBusy("save");
    setError("");
    try {
      // the layers are put together on the server (the page cannot save pictures drawn from the storage)
      const res = await fetch("/api/designer/imitate/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId }) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "تعذّر تركيب الصورة.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "تصميمي.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر حفظ الصورة.");
    } finally {
      setBusy("");
    }
  }

  // ─────────────── the start: nothing is taken apart yet ───────────────
  if (!design) {
    return (
      <div className="im-wrap">
        <div className="dz-msg bot">
          <h3>🎯 قلّد أي تصميم</h3>
          <p>ارفع تصميمًا عجبك (بوستر، بطاقة، غلاف، منشور) وسوّه لك على كيفك:</p>
          <ol className="im-steps">
            <li><b>نفكّكه</b> إلى طبقات بأسماء: الخلفية، العنوان، الكلام، الصور…</li>
            <li><b>تختار</b> لكل طبقة: شيلها، أو غيّر كلامها بنفس الخط، أو بدّلها بوصفك.</li>
            <li><b>نركّبه</b> وتحمّله، وتشوف «قبل وبعد».</li>
          </ol>
          <p className="dz-muted" style={{ fontSize: 12 }}>الفصل يخصم نحو ٣ عملات، وكل تبديل أو كتابة جديدة نحو عملة، و«شيلها» ببلاش.</p>
        </div>
        <div className="im-form">
          <label className="dz-muted" htmlFor="im-wants">وش تبي تغيّر في هذا التصميم؟ (اختياري، بس يخلّي الفصل أدق)</label>
          <textarea id="im-wants" value={wants} onChange={(e) => setWants(e.target.value)} maxLength={600} rows={3} dir="rtl" placeholder="مثال: غيّر العنوان من زينب إلى علي بنفس الخط، شيل صور المشاركين واترك الإطارات فاضية، بدّل الشعار، وغيّر اسم الحسينية" disabled={!!busy} />
        </div>
        <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => void choose(e.target.files)} />
        {busy ? (
          <div className="dz-msg bot" role="status">
            <b>{busy === "upload" ? "أرفع التصميم…" : "نفكّك التصميم إلى طبقات…"}</b>
            <small>{busy === "upload" ? "" : "نقرأه أول ونحدد طبقاته، وبعدها نفصلها (نحو دقيقتين). لا تقفل الصفحة."}</small>
          </div>
        ) : (
          <div className="dz-actions">
            <button type="button" className="dz-opt dz-opt-main" onClick={() => picker.current?.click()}>📤 ارفع التصميم اللي تبي تقلّده</button>
            <button type="button" className="dz-mini" onClick={onClose}>رجوع</button>
          </div>
        )}
        {error && <p className="dz-error" role="alert">{error}</p>}
      </div>
    );
  }

  // ─────────────── the layers ───────────────
  const layers = design.layers.filter((l) => l.kind === "image");
  const front = [...layers].reverse();
  const hiddenCount = layers.filter((l) => l.hidden).length;
  return (
    <div className="im-wrap">
      <div className="im-grid">
        <div className="im-view">
          <Stage design={design} before={before} />
          <div className="dz-done-row">
            {design.imitateUrl && (
              <button type="button" className="dz-mini" aria-pressed={before} onPointerDown={() => setBefore(true)} onPointerUp={() => setBefore(false)} onPointerLeave={() => setBefore(false)} onClick={() => setBefore((b) => !b)} title="اضغط وامسك لتشوف الأصل">
                👁️ قبل / بعد
              </button>
            )}
            <button type="button" className="dz-opt dz-opt-main" disabled={!!busy} onClick={() => void save()}>{busy === "save" ? "…" : "💾 حمّل PNG"}</button>
            <button type="button" className="dz-mini" disabled={!!busy} onClick={onClose}>تصميم جديد</button>
          </div>
        </div>

        <div className="im-layers">
          <h4>طبقات تصميمك{hiddenCount ? ` · ${hiddenCount} مشالة` : ""}</h4>
          {busy === "edit" && (
            <div className="dz-msg bot" role="status"><b>{working ?? "أعدّل الطبقة…"}</b><small>نحو نصف دقيقة. لا تقفل الصفحة.</small></div>
          )}
          <ul>
            {front.map((l) => {
              const kind: ImitateKind = isImitateKind(l.ikind) ? l.ikind : "other";
              const acts: ImitateAction[] = ACTIONS[kind];
              const isOpen = open?.layer === l.id;
              return (
                <li key={l.id} className={l.hidden ? "im-off" : ""}>
                  <div className="im-row">
                    <span className="im-name">{KIND_ICON[kind]} {l.name ?? "طبقة"}</span>
                    {l.hidden ? (
                      <button type="button" className="dz-mini" disabled={!!busy} onClick={() => void change(l.id, { op: "show" }, "")}>↩️ رجّعها</button>
                    ) : (
                      <span className="im-acts">
                        {acts.map((a) => (
                          <button key={a} type="button" className="dz-mini" disabled={!!busy} aria-pressed={isOpen && open?.action === a} onClick={() => (a === "hide" ? void change(l.id, { op: "hide" }, "") : a === "swap" ? (swapFor.current = l.id, swapper.current?.click()) : (setOpen(isOpen && open?.action === a ? null : { layer: l.id, action: a }), setText("")))}>
                            {actionLabel(kind, a)}
                          </button>
                        ))}
                      </span>
                    )}
                  </div>
                  {!l.hidden && (
                    <div className="im-place" role="group" aria-label={`حجم ومكان ${l.name ?? "الطبقة"}`}>
                      <button type="button" className="dz-mini" disabled={!!busy} onClick={() => void change(l.id, { op: "place", step: { scale: 0.9 } }, "")} title="تصغير">➖</button>
                      <button type="button" className="dz-mini" disabled={!!busy} onClick={() => void change(l.id, { op: "place", step: { scale: 1.1 } }, "")} title="تكبير">➕</button>
                      <button type="button" className="dz-mini" disabled={!!busy} onClick={() => void change(l.id, { op: "place", step: { dy: -1.5 } }, "")} title="فوق">⬆️</button>
                      <button type="button" className="dz-mini" disabled={!!busy} onClick={() => void change(l.id, { op: "place", step: { dy: 1.5 } }, "")} title="تحت">⬇️</button>
                      <button type="button" className="dz-mini" disabled={!!busy} onClick={() => void change(l.id, { op: "place", step: { dx: -1.5 } }, "")} title="يسار">⬅️</button>
                      <button type="button" className="dz-mini" disabled={!!busy} onClick={() => void change(l.id, { op: "place", step: { dx: 1.5 } }, "")} title="يمين">➡️</button>
                    </div>
                  )}
                  {isOpen && open && (
                    <form className="im-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void change(l.id, open.action === "retext" ? { op: "retext", words: text } : { op: "replace", ask: text }, open.action === "retext" ? "أكتب الكلام الجديد بنفس الخط…" : "أبدّل الطبقة…"); }}>
                      <label className="dz-muted" htmlFor={`im-${l.id}`}>{open.action === "retext" ? "اكتب الكلام الجديد (كل أسطره)" : isPartKind(kind) ? "وش تبي يتغيّر؟ باقي الطبقة يبقى كما هو (مثال: بدّل «بمدينة الجرن» بـ«بالمبرز»، أو فرّغ البطاقة الأولى)" : "وش تبي يصير مكانها؟ (مثال: قبة مرقد الإمام علي بدل القبة الحالية)"}</label>
                      <textarea id={`im-${l.id}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={open.action === "retext" ? IMITATE.wordsMax : IMITATE.askMax} rows={2} autoFocus dir="rtl" />
                      <button type="submit" className="dz-opt dz-opt-main" disabled={!!busy || !text.trim()}>نفّذ (نحو عملة)</button>
                    </form>
                  )}
                </li>
              );
            })}
            <li>
              <div className="im-row">
                <span className="im-name">{KIND_ICON.background} الخلفية</span>
                <span className="im-acts">
                  <button type="button" className="dz-mini" disabled={!!busy} aria-pressed={open?.layer === "bg"} onClick={() => (setOpen(open?.layer === "bg" ? null : { layer: "bg", action: "replace" }), setText(""))}>بدّلها</button>
                </span>
              </div>
              {open?.layer === "bg" && (
                <form className="im-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void change("bg", { op: "replace", ask: text }, "أبدّل الخلفية…"); }}>
                  <label className="dz-muted" htmlFor="im-bg">وش تبي يتغيّر في الخلفية؟ (مثال: بدّل القبة بقبة مرقد الإمام علي)</label>
                  <textarea id="im-bg" value={text} onChange={(e) => setText(e.target.value)} maxLength={IMITATE.askMax} rows={2} autoFocus dir="rtl" />
                  <button type="submit" className="dz-opt dz-opt-main" disabled={!!busy || !text.trim()}>نفّذ (نحو عملة)</button>
                </form>
              )}
            </li>
          </ul>
        </div>
      </div>
      <input ref={swapper} type="file" accept="image/*" hidden onChange={(e) => void swapWith(e.target.files)} />
      {error && <p className="dz-error" role="alert">{error}</p>}
    </div>
  );
}
