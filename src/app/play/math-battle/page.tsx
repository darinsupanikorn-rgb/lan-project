import Link from "@/components/Link";
import BackButton from "@/components/BackButton";
import PlayPing from "@/components/PlayPing";
import MathBattleArena from "@/components/games/MathBattleArena";
import { getRoom } from "@/lib/mathBattle";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Math Battle — เล่นเกม" };

export default async function MathBattlePage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string; error?: string }>;
}) {
  const me = await getCurrentUser();
  const { room: rawCode = "", error = "" } = await searchParams;
  const code = String(rawCode); // ?room=a&room=b ส่งมาเป็น array
  const room = code ? await getRoom(code, me?.id) : null;

  return (
    <main className="narrow play-page">
      <BackButton />
      <PlayPing slug="math-battle" />

      <nav className="crumbs">
        <Link href="/">หน้าแรก</Link>
        <span className="sep">›</span>
        <Link href="/p/math-battle">Math Battle</Link>
        <span className="sep">›</span>
        <span className="cur">เล่น</span>
      </nav>

      <div className="play-head">
        <div>
          <h1 className="page-title">Math Battle</h1>
          <p className="page-sub">
            ตอบโจทย์คณิตให้ไวและถูก — เล่นคนเดียว หรือแข่งกับเพื่อนในแอป
          </p>
        </div>
        <Link className="btn soft" href="/p/math-battle">
          ดูรายละเอียดโปรเจค
        </Link>
      </div>

      <MathBattleArena
        me={me ? { id: me.id, username: me.username, name: me.name } : null}
        room={room}
        error={error}
      />
    </main>
  );
}
