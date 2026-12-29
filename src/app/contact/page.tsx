import { redirect } from "next/navigation";
import { getContactAdmin } from "@/lib/admin";
import { getCurrentUserLite } from "@/lib/session";

export const dynamic = "force-dynamic";

/** ปุ่ม "ติดต่อแอดมิน" ทุกจุดชี้มาที่นี่ แล้วพาเข้าห้องแชทกับแอดมินผู้รับเรื่อง */
export default async function ContactPage() {
  const me = await getCurrentUserLite();
  if (!me) redirect("/feedback?to=admin"); // ไม่มีบัญชีก็ฝากเรื่องไว้ได้
  const admin = await getContactAdmin();
  if (!admin) redirect("/feedback");
  redirect(admin.id === me.id ? "/chat" : `/chat/${admin.username}`);
}
