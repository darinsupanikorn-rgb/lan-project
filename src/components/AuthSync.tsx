"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

const AUTH_MARKER_COOKIE = "sila_auth";
const AUTH_CHANNEL = "sila-auth";
const REFRESH_COOLDOWN_MS = 3000;

const AUTH_MARKER_MAX_AGE = 30 * 24 * 60 * 60;

/** อ่าน marker จาก document.cookie (uid หรือ "guest") — ไม่มี cookie = guest */
function readAuthMarker(): string {
  try {
    const match = document.cookie.match(
      new RegExp(`(?:^|;\\s*)${AUTH_MARKER_COOKIE}=([^;]*)`),
    );
    const value = match ? decodeURIComponent(match[1]).trim() : "";
    return value || "guest";
  } catch {
    return "guest";
  }
}

/** เขียน marker ฝั่ง client (ไม่ httpOnly) — ใช้ล้างเป็น guest เมื่อ session ถูกเพิกถอนจากที่อื่น */
function writeAuthMarker(value: string) {
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${AUTH_MARKER_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${AUTH_MARKER_MAX_AGE}; SameSite=Lax${secure}`;
  } catch {
    /* ignore */
  }
}

/**
 * ซิงก์ layout ฝั่ง client กับ session ล่าสุดเมื่อมี login/logout จากแท็บอื่น:
 * -BroadcastChannel("sila-auth") — แท็บที่ layout อัปเดตแล้ว (หรือเพิ่งโหลดหน้า) จะ broadcast
 * - visibilitychange / focus / pageshow — กลับมาแท็บเดิม (รวม bfcache)
 * เทียบ marker cookie กับ uid ที่ layout render ไว้ → ต่างกันจึง router.refresh()
 * (ถ้า marker ตรงกันแล้วไม่ทำอะไร — กัน refresh วนซ้ำ)
 */
export default function AuthSync({ uid }: { uid: string }) {
  const router = useRouter();
  const uidRef = useRef(uid);
  const prevUid = useRef<string | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  // จำ mismatch ที่ refresh ไปแล้ว (ลองใหม่ได้หลัง cooldown) — กัน loop ถ้า refresh ไม่เปลี่ยน prop
  const lastRefresh = useRef({ key: "", at: 0 });

  const sync = useCallback(() => {
    const current = uidRef.current;
    const marker = readAuthMarker();
    if (marker === current) {
      lastRefresh.current = { key: "", at: 0 };
      return;
    }
    const key = `${current}<-${marker}`;
    const now = Date.now();
    const due = !(
      lastRefresh.current.key === key && now - lastRefresh.current.at < REFRESH_COOLDOWN_MS
    );
    // layout ฝั่ง server เป็น guest แล้วแต่ marker ยังเป็น uid เดิม (session ถูกเพิกถอน/หมดอายุจากอุปกรณ์อื่น)
    // → ล้าง marker เป็น "guest" หลัง refresh หนึ่งครั้ง กัน mismatch วนซ้ำทุก focus/visibilitychange
    if (current === "guest") writeAuthMarker("guest");
    if (!due) return;
    lastRefresh.current = { key, at: now };
    router.refresh();
  }, [router]);

  // prop เปลี่ยน = layout นี้ได้ user คนใหม่จาก server → แจ้งแท็บอื่นให้ refresh
  useEffect(() => {
    uidRef.current = uid;
    if (prevUid.current !== null && prevUid.current !== uid) {
      lastRefresh.current = { key: "", at: 0 };
      try {
        channelRef.current?.postMessage({ type: "auth", uid });
      } catch {
        /* ignore */
      }
    }
    prevUid.current = uid;
  }, [uid]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    const onFocus = () => sync();
    const onPageShow = () => sync();

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(AUTH_CHANNEL);
      channel.onmessage = () => sync();
      channelRef.current = channel;
    } catch {
      channel = null;
    }

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onPageShow);
    // หลัง full page load (เช่นกลับจาก OAuth callback) แจ้งแท็บอื่นว่าสถานะ auth อาจเปลี่ยนแล้ว
    try {
      channel?.postMessage({ type: "auth", uid: uidRef.current });
    } catch {
      /* ignore */
    }
    sync();

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onPageShow);
      if (channel) {
        channel.onmessage = null;
        channel.close();
      }
      if (channelRef.current === channel) channelRef.current = null;
    };
  }, [sync]);

  return null;
}
