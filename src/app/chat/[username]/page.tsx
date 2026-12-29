import Link from "@/components/Link";
import { notFound, redirect } from "next/navigation";
import Avatar from "@/components/Avatar";
import FollowButton from "@/components/FollowButton";
import ChatRoom from "@/components/ChatRoom";
import { toggleBlockAction, reportUserAction } from "@/app/actions";
import { didIBlock, getUserByUsername, isBlocked, isFollowing, messagesWith } from "@/lib/queries";
import { adminChatAllowed, getContactAdmin } from "@/lib/admin";
import { getCurrentUser } from "@/lib/session";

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
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=/chat/${username}`);
  if (me.username === username) redirect("/chat");

  const other = await getUserByUsername(username);
  if (!other) notFound();

  // ทักได้ทุกคน — ต้องติดตามคู่สนทนาก่อน (ฝั่งเดียวพอ ไม่ต้อง mutual)
  const [messages, iBlocked, blockedAny, iFollow, admin, withAdmin] = await Promise.all([
    messagesWith(me.id, other.id),
    didIBlock(me.id, other.id),
    isBlocked(me.id, other.id),
    isFollowing(me.id, other.id),
    getContactAdmin(),
    adminChatAllowed(me.id, other.id),
  ]);

  // ทักแอดมินได้เลยไม่ต้องติดตาม และแอดมินตอบคนที่ทักมาก่อนได้ (กฎเดียวกับ sendMessageAction)
  const toAdmin = admin?.id === other.id;
  const canChat = iFollow || toAdmin || withAdmin;

  // มีคนทักมาแล้วแต่เรายังไม่ติดตาม: อ่านได้ปกติ แค่ต้องติดตามก่อนจึงจะตอบได้
  const followFirst = (
    <div className="chat-blocked">
      ติดตาม {other.name} ก่อน{messages.length ? "จึงจะตอบได้" : "เพื่อเริ่มแชท"}
      <div className="chat-mutual-action">
        <FollowButton username={other.username} following={iFollow} refreshOnToggle />
      </div>
    </div>
  );

  return (
    <main className="chat-fs cr chat-thread-page">
      <div className="chat-fs-inner">
      <header className="cr-head">
        <Link href="/chat" className="cr-btn" aria-label="กลับไปหน้าแชท">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </Link>
        <Link href={`/u/${other.username}`} className="cr-who">
          <Avatar user={other} className="cx-av" />
          <span className="cx-main">
            <b>{other.name}{toAdmin && <em>แอดมิน</em>}</b>
            <small>@{other.username}</small>
          </span>
        </Link>
        <details className="cr-menu">
          <summary className="cr-btn" aria-label="ตัวเลือกเพิ่มเติม">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
              <circle cx="5.5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="18.5" cy="12" r="1.7" />
            </svg>
          </summary>
          <div className="cr-pop">
            <Link className="btn soft" href={`/u/${other.username}`}>ดูโปรไฟล์</Link>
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
      </header>

      {reported === "slow" && <div className="alert bad">รายงานถี่เกินไป รอสักครู่แล้วลองใหม่</div>}
      {reported && reported !== "slow" && (
        <div className="alert ok">
          ได้รับรายงานแล้ว ทีมงานจะตรวจสอบ — ถ้าผู้ใช้ถูกตัดคะแนนความประพฤติจนต่ำกว่า 50
          ระบบจะระงับการใช้งานบัญชีนั้น
        </div>
      )}

      <section className="chat-panel">
        {blockedAny ? (
          <div className="chat-blocked">
            {iBlocked
              ? "คุณบล็อกผู้ใช้นี้อยู่ — เลิกบล็อกก่อนจึงจะแชทต่อได้"
              : "ผู้ใช้นี้บล็อกคุณอยู่ จึงส่งข้อความไม่ได้"}
          </div>
        ) : !canChat && !messages.length ? (
          followFirst
        ) : (
          <ChatRoom
            key={`${other.id}:${messages.length}:${messages[messages.length - 1]?.id ?? ""}`}
            to={other.username}
            initial={messages}
            locked={canChat ? undefined : followFirst}
            starters={toAdmin ? ["แจ้งปัญหาการใช้งาน", "ถามเรื่องตรวจโปรเจค", "ขอความช่วยเหลือเรื่องบัญชี"] : undefined}
            other={{ initial: other.initial, avatar: other.avatar, avatarUrl: other.avatarUrl }}
          />
        )}
      </section>

      </div>
    </main>
  );
}
