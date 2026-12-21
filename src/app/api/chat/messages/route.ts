import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { messagesWith } from "@/lib/queries";
import { getCurrentUserLite } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * ดึงข้อความล่าสุดของห้องแชท (รองรับ incremental cursor `?otherId=...&after=...`)
 * - ถ้ามี `otherId` ไม่ต้องยิง DB แปลง username -> id ซ้ำทุก 4 วินาที
 * - ถ้ามี `after` จะดึงเฉพาะข้อความที่เพิ่งเข้ามาใหม่ และไม่อัปเดต read_at ถ้าไม่มีข้อความใหม่
 */
export async function GET(req: NextRequest) {
  const me = await getCurrentUserLite();
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const otherIdParam = (req.nextUrl.searchParams.get("otherId") ?? "").trim();
  const username = (req.nextUrl.searchParams.get("username") ?? "").trim();
  const after = (req.nextUrl.searchParams.get("after") ?? "").trim() || undefined;

  let targetId = otherIdParam;
  if (!targetId) {
    if (!username) return NextResponse.json({ error: "missing" }, { status: 400 });
    const target = await db
      .prepare("SELECT id FROM users WHERE username = ?")
      .get<{ id: string }>(username);
    if (!target) return NextResponse.json({ error: "notfound" }, { status: 404 });
    targetId = target.id;
  }

  if (targetId === me.id) {
    return NextResponse.json({ error: "notfound" }, { status: 404 });
  }

  const messages = await messagesWith(me.id, targetId, after);
  if (messages.some((m) => !m.mine)) {
    revalidateTag(`badges:${me.id}`, "max");
  }
  return NextResponse.json(
    { messages, incremental: Boolean(after) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
