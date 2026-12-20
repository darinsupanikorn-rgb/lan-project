"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

/** ปุ่มส่งฟอร์มที่เปลี่ยนเป็นข้อความกำลังดำเนินการ + disabled ระหว่างส่ง (React useFormStatus) */
export default function PendingSubmit({
  children,
  pendingLabel,
  className = "btn primary",
}: {
  children: ReactNode;
  pendingLabel: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? pendingLabel : children}
    </button>
  );
}
