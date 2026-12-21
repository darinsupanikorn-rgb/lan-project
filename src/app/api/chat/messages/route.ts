import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { messagesWith } from "@/lib/queries";
import { getCurrentUserLite } from "@/lib/session";

export const dynamic = "force-dynamic";

/** ดึงข้อความล่าสุดของห้องแชท (ใช้ poll เบา ๆ จาก ChatRoom) */
export async function GET(req: NextRequest) {
  const me = await getCurrentUserLite();
  if (!me) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const username = (req.nextUrl.searchParams.get("username") ?? "").trim();
  if (!username) return NextResponse.json({ error: "missing" }, { status: 400 });

  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get<{ id: string }>(username);
  if (!target || target.id === me.id) {
    return NextResponse.json({ error: "notfound" }, { status: 404 });
  }

  const messages = await messagesWith(me.id, target.id);
  return NextResponse.json({ messages }, { headers: { "Cache-Control": "no-store" } });
}
