import { redirect } from "next/navigation";
import ChatDirectory from "@/components/ChatDirectory";
import { conversationsFor, listUsers } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const me = await getCurrentUser();
  if (!me) redirect("/login?next=/chat");

  // ทักได้ทุกคน — ขอแค่ผู้ส่งติดตามคู่สนทนาก่อน (ไม่ต้องติดตามกันทั้งสองฝ่าย)
  const convos = await conversationsFor(me.id);
  const others = (await listUsers(20)).filter((u) => u.id !== me.id);

  return (
    <main className="narrow chat-list-page">
      <ChatDirectory convos={convos} others={others} />
    </main>
  );
}
