"use client";

import { useState } from "react";
import { setLanguageAction } from "@/app/actions";
import { LANG_COOKIE } from "@/i18n/core";

/** ปุ่มสลับภาษา ไทย / English — โหลดหน้าใหม่ทั้งหน้าเพื่อให้ทุกส่วนเป็นภาษาเดียวกัน */
export default function LangSwitch({ lang, signedIn }: { lang: "th" | "en"; signedIn: boolean }) {
  const [busy, setBusy] = useState(false);

  async function choose(next: "th" | "en") {
    if (next === lang || busy) return;
    setBusy(true);
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    if (signedIn) await setLanguageAction(next).catch(() => {});
    window.location.reload();
  }

  return (
    <div className="lang-switch" role="group" aria-label="ภาษา">
      <button type="button" lang="th" aria-pressed={lang === "th"} disabled={busy} onClick={() => choose("th")}>{"\u0E44\u0E17\u0E22"}</button>
      <button type="button" lang="en" aria-pressed={lang === "en"} disabled={busy} onClick={() => choose("en")}>English</button>
    </div>
  );
}
