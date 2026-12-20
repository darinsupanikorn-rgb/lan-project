import Link from "next/link";
import { redirect } from "next/navigation";
import Avatar from "@/components/Avatar";
import { conversationsFor, listUsers, mutualFollowIds } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { timeAgo } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const me = await getCurrentUser();
  if (!me) redirect("/login?next=/chat");

  // แชทส่วนตัวเปิดเฉพาะคู่ที่ติดตามกันทั้งสองฝ่าย
  const mutual = await mutualFollowIds(me.id);
  const convos = (await conversationsFor(me.id)).filter((c) => mutual.has(c.user.id));
  const others = (await listUsers(20)).filter((u) => u.id !== me.id && mutual.has(u.id));

  return (
    <main className="narrow narrow-wide">
      <h1 className="page-title">แชท</h1>
      <p className="page-sub">คุยกับนักพัฒนาโดยตรง — เปิดได้เมื่อติดตามกันทั้งสองฝ่ายแล้วเท่านั้น</p>

      <div className="chat-grid">
        <section>
          <div className="sec-head">
            <h2>
              <span className="idx">01</span>บทสนทนา
            </h2>
          </div>

          {convos.length === 0 ? (
            <p className="empty">ยังไม่มีบทสนทนา — เริ่มจากรายชื่อด้านขวา</p>
          ) : (
            <div className="chat-list">
              {convos.map((c) => (
                <Link className="chat-row" href={`/chat/${c.user.username}`} key={c.user.id}>
                  <Avatar user={c.user} />
                  <span className="chat-row-main">
                    <span className="chat-row-top">
                      <span className="chat-row-name">{c.user.name}</span>
                      <span className="chat-row-time">{timeAgo(c.lastAt)}</span>
                    </span>
                    <span className="chat-row-last">{c.last}</span>
                  </span>
                  {c.unread > 0 && <span className="side-badge">{c.unread}</span>}
                </Link>
              ))}
            </div>
          )}
        </section>

        <aside>
          <div className="sec-head">
            <h2>
              <span className="idx">02</span>นักพัฒนา
            </h2>
          </div>
          {others.length === 0 && (
            <p className="empty">ติดตามกันทั้งสองฝ่ายแล้วจะคุยกันได้ที่นี่</p>
          )}
          <div className="chat-list">
            {others.map((u) => (
              <Link className="chat-row" href={`/chat/${u.username}`} key={u.id}>
                <Avatar user={u} />
                <span className="chat-row-main">
                  <span className="chat-row-top">
                    <span className="chat-row-name">{u.name}</span>
                  </span>
                  <span className="chat-row-last">
                    @{u.username} · {u.projects} ผลงาน
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </aside>
      </div>
    </main>
  );
}
