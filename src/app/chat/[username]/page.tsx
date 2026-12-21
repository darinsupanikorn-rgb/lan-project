import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avatar from "@/components/Avatar";
import FollowButton from "@/components/FollowButton";
import MessageForm from "@/components/MessageForm";
import { toggleBlockAction, reportUserAction } from "@/app/actions";
import { timeAgo } from "@/lib/format";
import { didIBlock, getUserByUsername, isBlocked, isFollowing, isMutualFollow, messagesWith } from "@/lib/queries";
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

  // แชทส่วนตัวเปิดเฉพาะคู่ที่ติดตามกันทั้งสองฝ่าย
  const [messages, iBlocked, blockedAny, mutual, iFollow] = await Promise.all([
    messagesWith(me.id, other.id),
    didIBlock(me.id, other.id),
    isBlocked(me.id, other.id),
    isMutualFollow(me.id, other.id),
    isFollowing(me.id, other.id),
  ]);

  return (
    <main className="narrow chat-thread-page">
      <div className="chat-head">
        <Link href="/chat" className="chat-back" aria-label="กลับไปหน้าแชท">
          ‹
        </Link>
        <Avatar user={other} />
        <div className="chat-head-meta">
          <div className="chat-head-name">{other.name}</div>
          <div className="chat-head-handle">@{other.username}</div>
        </div>
        <Link className="btn soft chat-profile" href={`/u/${other.username}`}>
          ดูโปรไฟล์
        </Link>
      </div>

      {reported && (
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
        ) : !mutual ? (
          <div className="chat-blocked">
            แชทจะเปิดได้เมื่อติดตามกันทั้งสองฝ่าย
            <div className="chat-mutual-action">
              <FollowButton username={other.username} following={iFollow} />
            </div>
          </div>
        ) : (
          <>
            <div className="chat-thread">
              {messages.length === 0 && <p className="empty chat-empty">ยังไม่มีข้อความ — เริ่มทักได้เลย</p>}

              {messages.map((m) => (
                <div className={`bubble-row ${m.mine ? "mine" : ""}`} key={m.id}>
                  <div className="chat-bubble">{m.body}</div>
                  <div className="bubble-time">{timeAgo(m.at)}</div>
                </div>
              ))}
            </div>
            <MessageForm to={other.username} />
          </>
        )}
      </section>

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
    </main>
  );
}
