"use client";

import { useTransition } from "react";
import { deleteProjectAction } from "@/app/actions";

export default function DeleteProjectButton({ slug }: { slug: string }) {
  const [pending, start] = useTransition();

  return (
    <button
      type="button"
      className="btn danger-ghost"
      disabled={pending}
      title="ลบโปรเจค"
      onClick={() => {
        if (!confirm("ลบโปรเจคนี้ถาวร? ความคิดเห็นและยอดถูกใจจะหายไปด้วย")) return;
        const fd = new FormData();
        fd.set("slug", slug);
        start(async () => {
          await deleteProjectAction(fd);
        });
      }}
    >
      {pending ? "กำลังลบ…" : "ลบ"}
    </button>
  );
}
