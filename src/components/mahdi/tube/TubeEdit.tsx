"use client";

// The edit of a saved project by its uploader or the owner, from its watch screen: its words, whether members see it (the owner), its parts' names and
// «أهم اللحظات». The source and the cuts never change after saving (delete and add again for that).

import { useState } from "react";
import { mahdiFetch } from "@/lib/mahdi/client/fetch";
import { pointsByPart } from "@/lib/mahdi/tube/clean";
import { fmtClock, partTitle } from "@/lib/mahdi/tube/split";
import { TUBE_LIMITS, type TubeProject } from "@/lib/mahdi/tube/types";
import { useMahdi } from "../Provider";
import Sheet from "../Sheet";
import PointsEditor, { draftsOf, pointsOf } from "./PointsEditor";

function Form({ project, admin, onSaved, now }: { project: TubeProject; admin: boolean; onSaved: () => Promise<void>; now?: () => number }) {
  const { toast } = useMahdi();
  const [title, setTitle] = useState(project.title);
  const [speaker, setSpeaker] = useState(project.speaker);
  const [topic, setTopic] = useState(project.topic);
  const [about, setAbout] = useState(project.about);
  const [published, setPublished] = useState(project.published);
  const [names, setNames] = useState(() => project.parts.map((p) => p.title));
  const [drafts, setDrafts] = useState(() => draftsOf(project.parts.flatMap((p) => p.points)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    const typed = pointsOf(drafts);
    if (typed.error) return setError(typed.error);
    const spread = pointsByPart(typed.points, project.parts);
    if (spread.outside.length) return setError(`اللحظة ${fmtClock(spread.outside[0].at)} برّا أجزاء المقطع.`);
    setBusy(true);
    setError("");
    try {
      await mahdiFetch(`/api/mahdi/tube/${project.id}`, {
        method: "PATCH",
        json: { title, speaker, topic, about, ...(admin ? { published } : {}), parts: project.parts.map((p, i) => ({ id: p.id, title: names[i] ?? "", points: spread.byPart[i] })) },
      });
      await onSaved();
      toast("انحفظ التعديل");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="m-label">العنوان</span>
        <input className="m-field" value={title} maxLength={TUBE_LIMITS.title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="m-label">المتحدث</span>
          <input className="m-field" value={speaker} maxLength={TUBE_LIMITS.speaker} onChange={(e) => setSpeaker(e.target.value)} />
        </label>
        <label className="block">
          <span className="m-label">الموضوع</span>
          <input className="m-field" value={topic} maxLength={TUBE_LIMITS.topic} onChange={(e) => setTopic(e.target.value)} />
        </label>
      </div>
      <label className="block">
        <span className="m-label">عن المقطع</span>
        <textarea className="m-field min-h-24" value={about} maxLength={TUBE_LIMITS.about} onChange={(e) => setAbout(e.target.value)} />
      </label>
      {admin && (
        <label className="flex items-center gap-3 font-semibold">
          <input type="checkbox" className="size-5" checked={published} onChange={(e) => setPublished(e.target.checked)} />
          ظاهر للأعضاء
        </label>
      )}
      {project.parts.length > 1 && (
        <fieldset className="space-y-2">
          <legend className="m-label">أسماء الأجزاء (اختياري)</legend>
          {project.parts.map((p, i) => (
            <input
              key={p.id}
              className="m-field"
              value={names[i] ?? ""}
              maxLength={TUBE_LIMITS.partTitle}
              placeholder={`${partTitle(p.partNo, project.parts.length)} · ${fmtClock(p.startSec)} – ${fmtClock(p.endSec)}`}
              onChange={(e) => setNames((list) => list.map((x, j) => (j === i ? e.target.value : x)))}
              aria-label={`اسم ${partTitle(p.partNo, project.parts.length)}`}
            />
          ))}
        </fieldset>
      )}
      <div className="space-y-2">
        <p className="m-label">أهم اللحظات</p>
        <p className="m-hint">الوقت من بداية المقطع الأصلي، مثل 1:30.</p>
        <PointsEditor drafts={drafts} onChange={setDrafts} now={now} />
      </div>
      {error && <p className="m-error" role="alert">{error}</p>}
      <button type="button" className="m-btn m-btn-primary w-full" disabled={busy || !title.trim()} onClick={() => void save()}>
        {busy ? "لحظة…" : "احفظ"}
      </button>
    </div>
  );
}

export default function TubeEdit({ project, admin, open, onClose, onSaved, now }: { project: TubeProject; admin: boolean; open: boolean; onClose: () => void; onSaved: () => Promise<void>; now?: () => number }) {
  return (
    <Sheet open={open} onClose={onClose} title="عدّل المقطع" wide>
      {/* a fresh form each time it opens, from the project as it is now */}
      {open && (
        <Form
          project={project}
          admin={admin}
          now={now}
          onSaved={async () => {
            await onSaved();
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}
