"use client";

import { useEffect } from "react";
import { markNotificationsSeenAction } from "@/app/actions";

export default function MarkNotifSeen() {
  useEffect(() => {
    void markNotificationsSeenAction();
  }, []);
  return null;
}
