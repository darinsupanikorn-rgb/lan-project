import Link from "@/components/Link";
import BackButton from "@/components/BackButton";
import Avatar from "@/components/Avatar";
import { timeAgo } from "@/lib/format";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import {
  addPostCommentAction,
  createPostAction,
  deletePostAction,
  togglePostLikeAction,
} from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "แก๊งเกมเมอร์" };

type Post = {
  id: string;
  user_id: string;
  body: string;
  game: string | null;
  created_at: string;
  username: string;
  name: string;
  initial: string;
  avatar_a: string;
  avatar_b: string;
  likes: number;
  comments: number;
  liked: boolean;
};

type Cmt = {
  id: string;
  post_id: string;
  body: string;
  created_at: string;
  username: string;
  name: string;
};

export default async function CommunityPage() {
  const me = await getCurrentUser();
  const viewerId = me?.id ?? "";

  const posts = await db
    .prepare(
      `SELECT p.*, u.username, u.name, u.initial, u.avatar_a, u.avatar_b,
         (SELECT COUNT(*) FROM gc_likes l WHERE l.post_id = p.id) AS likes,
         (SELECT COUNT(*) FROM gc_comments c WHERE c.post_id = p.id) AS comments,
         EXISTS (SELECT 1 FROM gc_likes l2 WHERE l2.post_id = p.id AND l2.user_id = ?) AS liked
       FROM gc_posts p JOIN users u ON u.id = p.user_id
       ORDER BY p.created_at DESC LIMIT 30`,
    )
    .all<Post>(viewerId);

  const ids = posts.map((p) => p.id);
  const cmts = ids.length
    ? await db
        .prepare(
          `SELECT c.id, c.post_id, c.body, c.created_at, u.username, u.name
           FROM gc_comments c JOIN users u ON u.id = c.user_id
           WHERE c.post_id = ANY(?) ORDER BY c.created_at ASC`,
        )
        .all<Cmt>(ids)
    : [];

  const byPost = new Map<string, Cmt[]>();
  for (const c of cmts) {
    const list = byPost.get(c.post_id) ?? [];
    list.push(c);
    byPost.set(c.post_id, list);
  }

  const members = await db.prepare("SELECT COUNT(*) AS n FROM users").get<{ n: number }>();

  return (
    <main className="narrow planner">
      <BackButton />

      <div className="planner-head">
        <div>
          <h1 className="page-title">แก๊งเกมเมอร์</h1>
          <p className="page-sub">คอมมูนิตี้คนเล่นเกม — คุย หาทีม แชร์โมเมนต์</p>
        </div>
        <Link className="btn soft" href="/p/gamer-community-hub">
          ดูโปรเจค
        </Link>
      </div>

      <div className="planner-sum">
        <div>
          <b>{posts.length}</b>
          <span>โพสต์ล่าสุด</span>
        </div>
        <div>
          <b>{posts.reduce((s, p) => s + p.likes, 0)}</b>
          <span>ถูกใจ</span>
        </div>
        <div>
          <b>{members?.n ?? 0}</b>
          <span>สมาชิก</span>
        </div>
      </div>

      {me ? (
        <form className="gc-compose" action={createPostAction}>
          <Avatar user={me} />
          <div className="gc-compose-main">
            <textarea
              name="body"
              rows={2}
              maxLength={500}
              required
              placeholder="วันนี้เล่นอะไรอยู่ / อยากหาทีม / มีโมเมนต์อะไรจะแชร์…"
            />
            <div className="gc-compose-row">
              <input name="game" maxLength={40} placeholder="ชื่อเกม (ไม่บังคับ)" aria-label="ชื่อเกม" />
              <button className="btn primary" type="submit">
                โพสต์
              </button>
            </div>
          </div>
        </form>
      ) : (
        <p className="empty">
          <Link href="/login?next=/play/gamer-community-hub">เข้าสู่ระบบ</Link> เพื่อโพสต์และคอมเมนต์
        </p>
      )}

      {posts.length === 0 && <p className="empty">ยังไม่มีโพสต์ — เริ่มคุยเป็นคนแรก</p>}

      <div className="gc-feed">
        {posts.map((p) => (
          <article className="gc-post" key={p.id}>
            <div className="gc-head">
              <Avatar
                user={{ initial: p.initial, avatar: [p.avatar_a, p.avatar_b], avatarUrl: "" }}
              />
              <div className="gc-who">
                <Link href={`/u/${p.username}`}>{p.name}</Link>
                <span>{timeAgo(p.created_at)}</span>
              </div>
              {p.game && <span className="gc-game">🎮 {p.game}</span>}
            </div>

            <p className="gc-body">{p.body}</p>

            <div className="gc-acts">
              <form action={togglePostLikeAction}>
                <input type="hidden" name="id" value={p.id} />
                <button className={`gc-act ${p.liked ? "on" : ""}`} type="submit">
                  {p.liked ? "♥" : "♡"} {p.likes}
                </button>
              </form>
              <span className="gc-act">💬 {p.comments}</span>

              {me?.id === p.user_id && (
                <form action={deletePostAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className="gc-act del" type="submit">
                    ลบ
                  </button>
                </form>
              )}
            </div>

            <div className="gc-comments">
              {(byPost.get(p.id) ?? []).map((c) => (
                <div className="gc-cmt" key={c.id}>
                  <Link href={`/u/${c.username}`}>{c.name}</Link>
                  <span>{c.body}</span>
                </div>
              ))}

              {me && (
                <form className="gc-cmt-form" action={addPostCommentAction}>
                  <input type="hidden" name="postId" value={p.id} />
                  <input name="body" maxLength={300} placeholder="แสดงความคิดเห็น…" />
                  <button type="submit">ส่ง</button>
                </form>
              )}
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
