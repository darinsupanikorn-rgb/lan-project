"use client";

import { useEffect } from "react";
import { pingProjectPlayAction } from "@/app/actions";

/** นับครั้งที่คนเข้าเล่นแอปนี้ (ตัวโปรเจค) */
export default function PlayPing({ slug }: { slug: string }) {
  useEffect(() => {
    void pingProjectPlayAction(slug);
  }, [slug]);
  return null;
}
