import { redirect } from "next/navigation";
import ChatDirectory from "@/components/ChatDirectory";
import { conversationsFor, listUsersForChatDirectory } from "@/lib/queries";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const me = await getSessionUser();
  if (!me) redirect("/login?next=/chat");

  // ทักได้ทุกคน — ขอแค่ผู้ส่งติดตามคู่สนทนาก่อน (ยิงทั้งสองคิวรีพร้อมกันและใช้ directory cache เบา ๆ)
  const [convos, allUsers] = await Promise.all([
    conversationsFor(me.id),
    listUsersForChatDirectory(20),
  ]);
  const others = allUsers.filter((u) => u.id !== me.id);

  return (
    <main className="narrow chat-list-page">
      <ChatDirectory convos={convos} others={others} />
    </main>
  );
}
