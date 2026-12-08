"use client";

import { useEffect } from "react";
import { pingProjectViewAction } from "@/app/actions";

export default function ViewPing({ slug }: { slug: string }) {
  useEffect(() => {
    void pingProjectViewAction(slug);
  }, [slug]);
  return null;
}
