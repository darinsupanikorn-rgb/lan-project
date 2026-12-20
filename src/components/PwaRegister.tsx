"use client";

import { useEffect } from "react";

/** ลงทะเบียน service worker เพื่อให้ติดตั้งเป็นแอปบนมือถือได้ */
export default function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        /* เงียบไว้ — แอปยังทำงานปกติ */
      });
    };

    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });

    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
