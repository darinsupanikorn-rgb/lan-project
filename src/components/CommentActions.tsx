"use client";

import { useState } from "react";
import { deleteCommentAction, editCommentAction } from "@/app/actions";

/** แก้ไข/ลบความคิดเห็นของตัวเอง (เฉพาะเจ้าของ) */
export default function CommentActions({
  id,
  slug,
  body,
}: {
  id: string;
  slug: string;
  body: string;
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  if (editing) {
    return (
      <form className="cmt-edit" action={editCommentAction} onSubmit={() => setEditing(false)}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="slug" value={slug} />
        <textarea name="body" className="cmt-input" rows={2} defaultValue={body} maxLength={2000} required />
        <span className="cmt-edit-acts">
          <button className="btn sm primary" type="submit">บันทึก</button>
          <button className="btn sm" type="button" onClick={() => setEditing(false)}>ยกเลิก</button>
        </span>
      </form>
    );
  }

  if (confirming) {
    return (
      <form
        action={deleteCommentAction}
        className="cmt-del-confirm"
        onSubmit={() => setConfirming(false)}
      >
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="slug" value={slug} />
        <span>ลบความคิดเห็นนี้?</span>
        <button className="btn sm danger" type="submit">ลบ</button>
        <button className="btn sm" type="button" onClick={() => setConfirming(false)}>ยกเลิก</button>
      </form>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setEditing(true)}>แก้ไข</button>
      <button type="button" onClick={() => setConfirming(true)}>ลบ</button>
    </>
  );
}
