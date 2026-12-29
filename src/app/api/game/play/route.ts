import { NextResponse } from "next/server";
import { sanitizeExternalHref } from "@/lib/links";
import { isPlayable } from "@/lib/playables";
import { ensureCurrentGame, getProjectById } from "@/lib/queries";
import { GAME_OPEN } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * บันทึกหลักฐานว่าผู้เล่นกดเข้าไปเล่นมินิเกมประจำสัปดาห์จริงก่อน Redirect ไปยังตัวเกม
 * (รองรับทั้งเกมในเว็บ /play/*, เกมลิงก์เว็บภายนอก และกรณีเจ้าของโปรเจคกดทดสอบเองโดยไม่ปั่นยอดวิวสาธารณะ)
 */
export async function GET(req: Request) {
  const me = await getCurrentUser();
  const game = await ensureCurrentGame();
  if (!game) {
    return NextResponse.redirect(new URL("/game", req.url));
  }

  const project = await getProjectById(game.project_id, me?.id ?? null);
  if (!project) {
    return NextResponse.redirect(new URL("/game", req.url));
  }

  if (me && !me.banned) {
    // คีย์เดียวกับที่ submitGameResultAction ใช้ตรวจ (game-open | ผู้ใช้ | เกม)
    await allowAttempt("game-open", me.id, game.id, GAME_OPEN);
  }

  if (isPlayable(project.slug)) {
    return NextResponse.redirect(new URL(`/play/${project.slug}`, req.url));
  }

  const live = project.links.find((l) => l.kind === "live" && sanitizeExternalHref(l.href));
  const safeExternal = live ? sanitizeExternalHref(live.href) : "";
  if (safeExternal) {
    if (safeExternal.startsWith("/")) {
      return NextResponse.redirect(new URL(safeExternal, req.url));
    }
    return NextResponse.redirect(safeExternal);
  }

  return NextResponse.redirect(new URL(`/p/${project.slug}`, req.url));
}
