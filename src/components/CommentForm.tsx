"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { addCommentAction } from "@/app/actions";
import { requireLogin } from "@/components/LoginRequiredModal";

type ReplyTarget = { id: string; name: string };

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
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);

  useEffect(() => {
    function onReply(e: Event) {
      const detail = (e as CustomEvent<ReplyTarget>).detail;
      if (detail?.id) {
        setReplyTo(detail);
        inputRef.current?.focus();
      }
    }
    window.addEventListener("sila:reply", onReply);
    return () => window.removeEventListener("sila:reply", onReply);
  }, []);

  if (!userName) {
    return (
      <div className="cmt-login">
        <button
          type="button"
          className="btn soft"
          onClick={() => requireLogin(`/p/${slug}`)}
        >
          เข้าสู่ระบบเพื่อร่วมแสดงความคิดเห็น
        </button>
      </div>
    );
  }

  return (
    <>
      <form
        ref={formRef}
        className="cmt-form"
        // onSubmit ไม่ใช่ action: React ล้างฟอร์มเองหลัง action จบ แม้ส่งไม่ผ่าน → ข้อความหาย
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          const fd = new FormData(e.currentTarget);
          setError(null);
          start(async () => {
            try {
              const problem = await addCommentAction(fd);
              if (problem) {
                setError(problem);
                return;
              }
              formRef.current?.reset();
              setReplyTo(null);
            } catch (err) {
              // redirect ของ server action (เช่น หมด session) ต้องให้ทำงานต่อ ไม่ใช่ error
              const digest = (err as { digest?: string })?.digest ?? "";
              if (typeof digest === "string" && digest.includes("NEXT_REDIRECT")) throw err;
              // ไม่ reset ฟอร์ม: ข้อความที่พิมพ์ไว้ยังอยู่ ให้ผู้ใช้กดส่งใหม่ได้
              setError("ส่งความคิดเห็นไม่สำเร็จ กรุณาลองอีกครั้ง");
            }
          });
        }}
      >
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="parentId" value={replyTo?.id ?? ""} />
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
          ref={inputRef}
          className="cmt-input"
          name="body"
          rows={1}
          required
          maxLength={2000}
          placeholder={
            replyTo ? `ตอบกลับ ${replyTo.name}…` : "แลกเปลี่ยนความคิดเห็นกับนักพัฒนา…"
          }
        />
        <button className="btn primary cmt-send" type="submit" disabled={pending}>
          {pending ? "กำลังส่ง…" : "ส่ง"}
        </button>
      </form>
      {replyTo && (
        <p className="cmt-reply-chip">
          กำลังตอบกลับ <b>{replyTo.name}</b>
          <button type="button" aria-label="ยกเลิกการตอบกลับ" onClick={() => setReplyTo(null)}>
            ✕
          </button>
        </p>
      )}
      {error && (
        <p className="alert bad cmt-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
