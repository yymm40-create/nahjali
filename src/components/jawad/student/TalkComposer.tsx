"use client";

// The message box of the talk with صادق, from the very first message (the owner, 20 December 2026: «يمديك تسجل صوت
// ويمديك ترفع مرفقات من البداية»): 📎 files and pictures, 🎤 a voice message written by ElevenLabs Scribe (as in
// «صانع المحتوى»), and the text.

import { useRef, type ReactNode } from "react";
import Icon from "@/components/jawad/Icon";
import MicButton from "@/components/robots/MicButton";

export const TALK_ACCEPT = "application/pdf,image/*,video/*,audio/*,.pdf,.mp3,.m4a,.wav,.mp4,.mov,.webm";

export default function TalkComposer({
  value,
  onChange,
  onSend,
  onFiles,
  disabled = false,
  sending = false,
  placeholder,
  label,
  onError,
  hint,
  voiceApi,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  sending?: boolean;
  placeholder: string;
  label: string;
  onError?: (m: string) => void;
  /** one small line under the box (what a reply costs) */
  hint?: ReactNode;
  /** where a voice message is written out (a visitor has their own) */
  voiceApi?: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="sticky bottom-0 mt-3 bg-gradient-to-t from-[var(--jw-bg,#fff)] via-[var(--jw-bg,#fff)] pt-2 pb-3">
      <div className="jw-panel flex items-end gap-2 p-2">
        <button type="button" className="jw-btn !min-h-11 !px-3" onClick={() => fileRef.current?.click()} aria-label="ارفع ملف أو صور" title="PDF أو صور أو فيديو أو تسجيل" disabled={disabled}>
          📎
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept={TALK_ACCEPT}
          onChange={(e) => {
            const list = [...(e.target.files ?? [])];
            e.target.value = "";
            if (list.length) onFiles(list);
          }}
        />
        <MicButton api={voiceApi} onText={(t) => onChange(value.trim() ? `${value.trim()} ${t}` : t)} onError={onError} disabled={disabled || sending} className="jw-btn !min-h-11 !px-3" />
        <textarea
          className="jw-textarea !min-h-11 flex-1 resize-none"
          rows={Math.min(6, Math.max(1, value.split("\n").length))}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          dir="auto"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSend();
            }
          }}
          aria-label={label}
        />
        <button type="button" className="jw-btn jw-btn-primary !min-h-11 !px-4" onClick={onSend} disabled={!value.trim() || sending || disabled} aria-label="أرسل">
          {sending ? <span className="jw-spinner !border-white/40 !border-t-white" aria-hidden /> : <Icon name="chevronLeft" size={18} />}
        </button>
      </div>
      {hint && <p className="mt-1 text-center text-[11px] text-jw-faint">{hint}</p>}
    </div>
  );
}
