"use client";

import { useState, useTransition } from "react";
import { toggleFollowAction } from "@/app/actions";

export default function FollowButton({
  username,
  following,
  disabled,
}: {
  username: string;
  following: boolean;
  disabled?: boolean;
}) {
  const [state, setState] = useState(following);
  const [pending, start] = useTransition();

  function onClick() {
    if (disabled || pending) return;
    setState((s) => !s);
    start(async () => {
      await toggleFollowAction(username);
    });
  }

  return (
    <button
      type="button"
      className={`btn ${state ? "soft" : "primary"}`}
      onClick={onClick}
      disabled={pending}
      aria-pressed={state}
    >
      {state ? "กำลังติดตาม" : "ติดตาม"}
    </button>
  );
}
