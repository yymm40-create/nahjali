"use client";

// «التنبيه بوقت كل شي»: on or off for all the hours, and whether this phone gets it. Like every bell in the app it never asks for
// notifications itself: it links to «التذكير», the one place that does.

import Link from "next/link";
import { useEffect, useState } from "react";
import { t } from "@/lib/mahdi/i18n";
import { deviceState, type Device } from "@/lib/mahdi/client/push";
import Icon from "../Icon";
import Sheet from "../Sheet";

const NOTE: Partial<Record<Device, string>> = {
  unsupported: t.notify.unsupported,
  "needs-install": t.notify.iosHint,
  "not-configured": t.notify.notConfigured,
  denied: t.notify.denied,
  off: t.alert.deviceOff,
};

export default function RingButton({ on, quiet, onToggle }: { on: boolean; quiet: string | null; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<Device>("checking");
  useEffect(() => {
    let live = true;
    deviceState()
      .then((d) => live && setDevice(d))
      .catch(() => live && setDevice("unsupported"));
    return () => {
      live = false;
    };
  }, []);
  const note = NOTE[device];
  return (
    <>
      <button type="button" className="m-btn m-btn-quiet w-full" onClick={() => setOpen(true)}>
        <Icon name="bell" size={18} /> {!on ? "التنبيه بوقت كل شي: موقّف" : note ? "فعّل التنبيه بوقت كل شي" : "التنبيه بوقت كل شي: شغال"}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="التنبيه بوقت كل شي">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="font-semibold">نبّهني لما يبدأ وقته</p>
              <p className="m-hint">يجيك على الجوال اسم الشي ولين متى، وما يجيك إذا خلّصته قبل وقته.</p>
            </div>
            <button type="button" role="switch" aria-checked={on} aria-label="نبّهني لما يبدأ وقته" className="m-switch shrink-0" onClick={onToggle} />
          </div>
          {on && note && (
            <p className="m-note text-sm">
              {note}{" "}
              {device === "off" && (
                <Link href="/mahdi/more/notifications" className="m-gold font-semibold underline">
                  {t.alert.openReminders}
                </Link>
              )}
            </p>
          )}
          {on && (
            <p className="m-hint m-num">
              {quiet && `في وقت الهدوء (${quiet}) ما يجيك شي، وتغيّره من «التذكير». `}
              ولو تبي توقفه عن شي واحد: اضغط عليه وطفّ «نبّهني بوقته».
            </p>
          )}
        </div>
      </Sheet>
    </>
  );
}
