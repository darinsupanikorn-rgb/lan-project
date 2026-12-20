"use client";

import { useState, useTransition } from "react";
import { toggleFollowAction } from "@/app/actions";
import { requireLogin } from "@/components/LoginRequiredModal";

export default function FollowButton({
  username,
  following,
  disabled,
  guest,
}: {
  username: string;
  following: boolean;
  disabled?: boolean;
  guest?: boolean;
}) {
  const [state, setState] = useState(following);
  const [pending, start] = useTransition();

  function onClick() {
    if (guest) {
      requireLogin(`/u/${username}`);
      return;
    }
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
