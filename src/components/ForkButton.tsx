"use client";

import { useState, useTransition } from "react";
import { toggleForkAction } from "@/app/actions";
import { formatCount } from "@/lib/format";

export default function ForkButton({
  projectId,
  slug,
  forked,
  count,
  disabled,
}: {
  projectId: string;
  slug: string;
  forked: boolean;
  count: number;
  disabled?: boolean;
}) {
  const [state, setState] = useState({ forked, count });
  const [pending, start] = useTransition();

  function onClick() {
    if (disabled || pending) return;
    setState((s) => ({
      forked: !s.forked,
      count: Math.max(0, s.count + (s.forked ? -1 : 1)),
    }));
    start(async () => {
      await toggleForkAction(projectId, slug);
    });
  }

  return (
    <button
      type="button"
      className={`btn fork-btn ${state.forked ? "is-forked" : ""}`}
      onClick={onClick}
      disabled={pending}
      aria-pressed={state.forked}
      title="รีโปรเจค = เก็บโปรเจคนี้ไว้บนโปรไฟล์ของคุณ"
    >
      <span className="fork-ico" aria-hidden="true">
        ⑂
      </span>
      <span className="num">{formatCount(state.count)}</span> รีโปรเจค
    </button>
  );
}
