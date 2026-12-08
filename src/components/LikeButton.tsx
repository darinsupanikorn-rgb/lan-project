"use client";

import { useState, useTransition } from "react";
import { toggleLikeAction } from "@/app/actions";
import { formatCount } from "@/lib/format";

export default function LikeButton({
  projectId,
  slug,
  liked,
  count,
  disabled,
}: {
  projectId: string;
  slug: string;
  liked: boolean;
  count: number;
  disabled?: boolean;
}) {
  const [state, setState] = useState({ liked, count });
  const [pending, start] = useTransition();

  function onClick() {
    if (disabled || pending) return;
    setState((s) => ({
      liked: !s.liked,
      count: Math.max(0, s.count + (s.liked ? -1 : 1)),
    }));
    start(async () => {
      await toggleLikeAction(projectId, slug);
    });
  }

  return (
    <button
      type="button"
      className={`btn like-btn ${state.liked ? "is-liked" : ""}`}
      onClick={onClick}
      disabled={pending}
      aria-pressed={state.liked}
    >
      <span className="heart-ico">{state.liked ? "♥" : "♡"}</span>
      <span className="num">{formatCount(state.count)}</span> ถูกใจ
    </button>
  );
}
