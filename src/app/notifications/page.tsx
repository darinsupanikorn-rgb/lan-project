import GuestGate from "@/components/GuestGate";
import Link from "@/components/Link";
import { notificationsFor } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { timeAgo } from "@/lib/format";
import Avatar from "@/components/Avatar";
import MarkNotifSeen from "@/components/MarkNotifSeen";
import { currentLang, translateFields } from "@/lib/translate";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const me = await getCurrentUser();
  if (!me) return <GuestGate title="การแจ้งเตือน" text="ที่นี่จะบอกเมื่อมีคนถูกใจ คอมเมนต์ หรือติดตามคุณ" next="/notifications" />;

  const lang = await currentLang();
  const items = await translateFields(await notificationsFor(me.id), lang === "en" ? ["projectTitle", "body"] : ["body"], {
    to: lang,
    send: () => me.visibility === "public",
  });

  return (
    <main className="narrow">
      <h1 className="page-title">การแจ้งเตือน</h1>
      <p className="page-sub">{items.length} รายการล่าสุด</p>

      <MarkNotifSeen />

      {items.length === 0 ? (
        <p className="empty">ยังไม่มีการแจ้งเตือน</p>
      ) : (
        <div className="notif-list">
          {items.map((n) => (
            <div className="notif-row" key={n.id}>
              <Avatar user={n.actor} />
              <div className="notif-main">
                <div className="notif-text">
                  <Link href={`/u/${n.actor.username}`}>{n.actor.name}</Link>{" "}
                  {n.type === "like" && "กดถูกใจโปรเจคของคุณ"}
                  {n.type === "comment" && "แสดงความคิดเห็นในโปรเจคของคุณ"}
                  {n.type === "follow" && "เริ่มติดตามคุณ"}
                  {n.projectTitle && (
                    <>
                      {" · "}
                      <Link href={`/p/${n.projectSlug}`}>{n.projectTitle}</Link>
                    </>
                  )}
                </div>
                {n.type === "comment" && n.body && (
                  <div className="notif-quote">“{n.body}”</div>
                )}
                <div className="notif-time">{timeAgo(n.at)}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
