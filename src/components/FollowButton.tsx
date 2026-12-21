"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toggleFollowAction } from "@/app/actions";
import { requireLogin } from "@/components/LoginRequiredModal";

export default function FollowButton({
  username,
  following,
  disabled,
  guest,
  refreshOnToggle,
}: {
  username: string;
  following: boolean;
  disabled?: boolean;
  guest?: boolean;
  refreshOnToggle?: boolean;
}) {
  const [state, setState] = useState(following);
  const [pending, start] = useTransition();
  const router = useRouter();

  function onClick() {
    if (guest) {
      requireLogin(`/u/${username}`);
      return;
    }
    if (disabled || pending) return;
    setState((s) => !s);
    start(async () => {
      await toggleFollowAction(username);
      if (refreshOnToggle) router.refresh();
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
