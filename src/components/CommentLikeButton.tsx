"use client";

import { useOptimistic, useTransition } from "react";
import { toggleCommentLikeAction } from "@/app/actions";
import { requireLogin } from "@/components/LoginRequiredModal";
import { HeartIcon } from "@/components/icons";

/** หัวใจให้ความคิดเห็น พร้อมจำนวน */
export default function CommentLikeButton({
  commentId,
  slug,
  likes,
  liked,
  guest,
}: {
  commentId: string;
  slug: string;
  likes: number;
  liked: boolean;
  guest: boolean;
}) {
  const [pending, start] = useTransition();
  const [state, setOptimistic] = useOptimistic(
    { likes, liked },
    (_prev, next: { likes: number; liked: boolean }) => next,
  );

  function onClick() {
    if (guest) {
      requireLogin(`/p/${slug}`);
      return;
    }
    if (pending) return;
    start(async () => {
      setOptimistic({
        liked: !state.liked,
        likes: state.likes + (state.liked ? -1 : 1),
      });
      await toggleCommentLikeAction(commentId, slug);
    });
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={state.liked ? "เลิกถูกใจความคิดเห็น" : "ถูกใจความคิดเห็น"}
      aria-pressed={state.liked}
      className={state.liked ? "liked" : undefined}
    >
      <HeartIcon size={14} filled={state.liked} /> {state.likes > 0 ? state.likes : ""}
    </button>
  );
}
