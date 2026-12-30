"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { postJson } from "@/lib/fetch";
import { createClient } from "@/lib/supabase/client";

/**
 * «افتح لي الدورة»: the second person takes the place paid for them. The course goes to the account that is signed in and stays on it,
 * so its e-mail is told beside the button, with a way to change it first.
 */
export default function FriendClaim({ token, email, loginHref }: { token: string; email: string; loginHref: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function take() {
    setBusy(true);
    setError("");
    try {
      await postJson("/api/course/friend", { token });
      // the page itself says it is open now (the button stays busy until it does)
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  async function other() {
    setBusy(true);
    await createClient().auth.signOut();
    router.push(loginHref);
    router.refresh();
  }
  return (
    <>
      <p className="cr-account">
        <span>تنفتح على حسابك</span>
        <b dir="ltr">{email}</b>
      </p>
      <button type="button" className="cr-cta" disabled={busy} onClick={() => void take()}>
        <span className="cr-cta-main">{busy ? "لحظة…" : "افتح لي الدورة"}</span>
      </button>
      {error && <p className="cr-error" role="alert">{error}</p>}
      <button type="button" className="cr-link" disabled={busy} onClick={() => void other()}>مو هذا حسابك؟ ادخل بحساب ثاني</button>
    </>
  );
}
