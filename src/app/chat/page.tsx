import GuestGate from "@/components/GuestGate";
import ChatDirectory from "@/components/ChatDirectory";
import { conversationsFor, listUsers } from "@/lib/queries";
import { getContactAdmin } from "@/lib/admin";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const me = await getCurrentUser();
  if (!me) return <GuestGate title="แชท" text="คุยกับคนทำแอปได้โดยตรง ต้องมีบัญชีก่อน เขาจะได้รู้ว่าคุยกับใคร" next="/chat" />;

  // ทักได้ทุกคน — ขอแค่ผู้ส่งติดตามคู่สนทนาก่อน (ไม่ต้องติดตามกันทั้งสองฝ่าย)
  const [convos, admin] = await Promise.all([conversationsFor(me.id), getContactAdmin()]);
  const others = (await listUsers(20)).filter((u) => u.id !== me.id);

  return (
    <main className="narrow chat-list-page">
      <ChatDirectory convos={convos} others={others} showContact={admin?.id !== me.id} />
    </main>
  );
}
