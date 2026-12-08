"use client";

import Link from "next/link";
import { useRef, useTransition } from "react";
import { addCommentAction } from "@/app/actions";

export default function CommentForm({
  slug,
  projectId,
  userName,
  userInitial,
  avatar,
}: {
  slug: string;
  projectId: string;
  userName?: string;
  userInitial?: string;
  avatar?: [string, string];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();

  if (!userName) {
    return (
      <div className="cmt-login">
        <Link href={`/login?next=/p/${slug}`}>เข้าสู่ระบบ</Link> เพื่อร่วมแสดงความคิดเห็น
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      className="cmt-form"
      action={(fd) => {
        start(async () => {
          await addCommentAction(fd);
          formRef.current?.reset();
        });
      }}
    >
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="projectId" value={projectId} />
      <span
        className="av"
        style={
          {
            "--av-a": avatar?.[0] ?? "#1a6ef5",
            "--av-b": avatar?.[1] ?? "#0f9d58",
          } as React.CSSProperties
        }
      >
        {userInitial ?? "?"}
      </span>
      <textarea
        className="cmt-input"
        name="body"
        rows={1}
        required
        maxLength={2000}
        placeholder="แลกเปลี่ยนความคิดเห็นกับนักพัฒนา…"
      />
      <button className="btn primary cmt-send" type="submit" disabled={pending}>
        {pending ? "กำลังส่ง…" : "ส่ง"}
      </button>
    </form>
  );
}
