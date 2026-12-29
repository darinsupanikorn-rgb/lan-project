"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

const CHANGED = "sila:device-list";

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "[]";
  } catch {
    return "[]";
  }
}

/**
 * รายการที่เก็บไว้ในเครื่องนี้เท่านั้น สำหรับผู้ที่ยังไม่เข้าสู่ระบบ
 * isItem ตรวจทุกแถวก่อนใช้ เพราะ localStorage แก้จากข้างนอกได้
 */
export function useDeviceList<T>(key: string, isItem: (x: unknown) => x is T): [T[], (next: T[]) => boolean] {
  const subscribe = useCallback((notify: () => void) => {
    window.addEventListener("storage", notify);
    window.addEventListener(CHANGED, notify);
    return () => {
      window.removeEventListener("storage", notify);
      window.removeEventListener(CHANGED, notify);
    };
  }, []);
  const raw = useSyncExternalStore(subscribe, () => read(key), () => "[]");
  const list = useMemo(() => {
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isItem) : [];
    } catch {
      return [];
    }
  }, [raw, isItem]);
  const save = useCallback(
    (next: T[]) => {
      try {
        localStorage.setItem(key, JSON.stringify(next.slice(0, 500)));
        window.dispatchEvent(new Event(CHANGED));
        return true;
      } catch {
        return false;
      }
    },
    [key],
  );
  return [list, save];
}
