import { NextResponse } from "next/server";
import { getRoom } from "@/lib/mathBattle";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const room = await getRoom(code);
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(room);
}
