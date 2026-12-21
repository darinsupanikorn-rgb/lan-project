import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avatar from "@/components/Avatar";
import FollowButton from "@/components/FollowButton";
import ChatRoom from "@/components/ChatRoom";
import { toggleBlockAction, reportUserAction } from "@/app/actions";
import { didIBlock, getUserByUsername, isBlocked, isFollowing, messagesWith } from "@/lib/queries";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const other = await getUserByUsername(username);
  return { title: other ? `แชทกับ ${other.name} — Lan Project` : "แชท — Lan Project" };
}

const REASONS = [
  "คุกคาม / กลั่นแกล้ง",
  "คำหยาบ / ไม่เหมาะสม",
  "สแปม / โฆษณา",
  "หลอกลวง",
  "อื่น ๆ",
];

export default async function ChatThreadPage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ reported?: string }>;
}) {
  const { username } = await params;
  const { reported } = await searchParams;
  const me = await getSessionUser();
  if (!me) redirect(`/login?next=/chat/${username}`);
  if (me.username === username) redirect("/chat");

  const other = await getUserByUsername(username);
  if (!other) notFound();

  // ทักได้ทุกคน — ต้องติดตามคู่สนทนาก่อน (ฝั่งเดียวพอ ไม่ต้อง mutual)
  const [messages, iBlocked, blockedAny, iFollow] = await Promise.all([
    messagesWith(me.id, other.id),
    didIBlock(me.id, other.id),
    isBlocked(me.id, other.id),
    isFollowing(me.id, other.id),
  ]);

  return (
    <main className="chat-fs chat-thread-page">
      <div className="chat-fs-inner">
      <div className="chat-head">
        <Link href="/chat" className="chat-exit" aria-label="ออกจากแชท">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          <span>ออก</span>
        </Link>
        <Avatar user={other} />
        <div className="chat-head-meta">
          <div className="chat-head-name">{other.name}</div>
          <div className="chat-head-handle">@{other.username}</div>
        </div>
        <Link className="btn soft chat-profile" href={`/u/${other.username}`} aria-label="ดูโปรไฟล์" title="ดูโปรไฟล์">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="3.5" />
            <path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
          </svg>
        </Link>
      </div>

      {reported && (
        <div className="alert ok">
          ได้รับรายงานแล้ว ทีมงานจะตรวจสอบ — ถ้าผู้ใช้ถูกตัดคะแนนความประพฤติจนต่ำกว่า 50
          ระบบจะระงับการใช้งานบัญชีนั้น
        </div>
      )}

      <details className="chat-mod">
        <summary>⚙ บล็อก / รายงาน</summary>

        <div className="chat-mod-body">
          <form action={toggleBlockAction}>
            <input type="hidden" name="username" value={other.username} />
            <button className="btn soft" type="submit">
              {iBlocked ? "เลิกบล็อก" : "บล็อกผู้ใช้นี้"}
            </button>
          </form>

          <form action={reportUserAction} className="chat-report">
            <input type="hidden" name="username" value={other.username} />
            <select name="reason" aria-label="เหตุผลที่รายงาน">
              {REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <input name="detail" maxLength={300} placeholder="รายละเอียด (ไม่บังคับ)" aria-label="รายละเอียด" />
            <button className="btn danger" type="submit">
              รายงาน
            </button>
          </form>
        </div>
      </details>

      <section className="chat-panel">
        {blockedAny ? (
          <div className="chat-blocked">
            {iBlocked
              ? "คุณบล็อกผู้ใช้นี้อยู่ — เลิกบล็อกก่อนจึงจะแชทต่อได้"
              : "ผู้ใช้นี้บล็อกคุณอยู่ จึงส่งข้อความไม่ได้"}
          </div>
        ) : !iFollow ? (
          <div className="chat-blocked">
            ติดตาม {other.name} ก่อนเพื่อเริ่มแชท
            <div className="chat-mutual-action">
              <FollowButton username={other.username} following={iFollow} refreshOnToggle />
            </div>
          </div>
        ) : (
          <ChatRoom
            key={`${other.id}:${messages.length}:${messages[messages.length - 1]?.id ?? ""}`}
            to={other.username}
            otherId={other.id}
            initial={messages}
            other={{ initial: other.initial, avatar: other.avatar, avatarUrl: other.avatarUrl }}
          />
        )}
      </section>

      </div>
    </main>
  );
}
