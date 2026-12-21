import Link from "next/link";
import AiGuestChat from "@/components/AiGuestChat";
import { askAiAction, clearAiAction } from "@/app/actions";
import { aiSuggestions } from "@/lib/ai";
import { aiHistory, getProject, type ProjectView } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "แชทบอท — Lan Project" };

const CARD_NOTES: Record<string, string> = {
  "ลงโปรเจคยังไง": "ขั้นตอนลงผลงาน",
  "รีโปรเจคคืออะไร": "เก็บโปรเจคไว้บนโปรไฟล์",
  "หาโปรเจคช่วยงานบัญชี": "ค้นตามปัญหาของคุณ",
  "มีมินิเกมอะไร": "ดูเกมที่เล่นได้",
  "ให้ดาวโปรไฟล์ยังไง": "คะแนนความน่าเชื่อถือ",
};

function GoLink({ href, label }: { href: string; label: string }) {
  if (href.endsWith(".md")) {
    return (
      <a className="btn soft ai-go" href={href} download>
        {label} ↓
      </a>
    );
  }
  return (
    <Link className="btn soft ai-go" href={href}>
      {label} →
    </Link>
  );
}

export default async function AiPage() {
  const me = await getCurrentUser();

  const history = me ? await aiHistory(me.id) : [];
  const hasThread = Boolean(me && history.length > 0);

  // โปรเจคที่อ้างถึงในประวัติ (โหลดล่วงหน้า ไม่ต้อง await ใน JSX)
  const projectBySlug = new Map<string, ProjectView>();
  if (me) {
    const slugs = new Set(history.flatMap((m) => m.meta.projects ?? []));
    for (const slug of slugs) {
      const p = await getProject(slug, me.id);
      if (p) projectBySlug.set(slug, p);
    }
  }

  const suggestions = aiSuggestions();

  return (
    <main className="chat-fs ai-fs">
      <div className="chat-fs-inner">
        <div className="chat-head ai-head">
          <Link href="/" className="chat-exit" aria-label="ออกจากแชทบอท">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            <span>ออก</span>
          </Link>
          <span className="ai-orb" aria-hidden="true">✦</span>
          <div className="chat-head-meta">
            <div className="chat-head-name">แชทบอท</div>
            <div className="chat-head-handle">ผู้ช่วย Lan Project</div>
          </div>
          {me && history.length > 0 && (
            <form action={clearAiAction} className="ai-clear-form">
              <button className="btn soft ai-clear" type="submit">
                ล้างแชท
              </button>
            </form>
          )}
        </div>

        <section className="chat-panel ai-panel">
          <div className="ai-scroll">

      {me && !hasThread && (
        <section className="ai-hero">
          <p className="ai-hello">สวัสดีครับ 👋 อยากให้ช่วยอะไร?</p>

          <form action={askAiAction}>
            <div className="ai-cards">
              {suggestions.map((s) => (
                <button className="ai-card" name="q" value={s} type="submit" key={s}>
                  <b>{s}</b>
                  <span>{CARD_NOTES[s] ?? "ถามผู้ช่วย"}</span>
                </button>
              ))}
            </div>
          </form>
        </section>
      )}

      {hasThread && (
        <div className="ai-thread">
          {me &&
            history.map((m) => (
              <div className={`ai-bubble ${m.role === "user" ? "me" : "bot"}`} key={m.id}>
                {m.role === "bot" && (
                  <span className="ai-who">
                    <i className="ai-mini" aria-hidden="true">✦</i> ผู้ช่วย
                  </span>
                )}
                <p>{m.body}</p>

                {m.role === "bot" && m.meta.projects && m.meta.projects.length > 0 && (
                  <div className="ai-projects">
                    {m.meta.projects.map((slug) => {
                      const p = projectBySlug.get(slug);
                      if (!p) return null;
                      return (
                        <Link className="ai-project" href={`/p/${p.slug}`} key={slug}>
                          <b>{p.title}</b>
                          <span>{p.tagline}</span>
                          <em>
                            โดย {p.author.name} · {p.category}
                          </em>
                        </Link>
                      );
                    })}
                  </div>
                )}

                {m.role === "bot" && m.meta.href && (
                  <GoLink href={m.meta.href} label={m.meta.hrefLabel ?? "ไปต่อ"} />
                )}

                {m.role === "bot" && m.meta.options && m.meta.options.length > 0 && (
                  <div className="ai-opts">
                    {m.meta.options.map((o) => (
                      <form action={askAiAction} key={o.q}>
                        <input type="hidden" name="q" value={o.q} />
                        <button className="q-chip" type="submit">
                          {o.label}
                        </button>
                      </form>
                    ))}
                  </div>
                )}
              </div>
            ))}

          <div id="latest" />
        </div>
      )}

        {me ? null : <AiGuestChat suggestions={suggestions} notes={CARD_NOTES} />}

        <p className="ai-note">
          ผู้ช่วยนี้ตอบจากคู่มือการใช้งานและคลังโปรเจคบนเซิร์ฟเวอร์ของ Lan Project — คำถามของคุณจะถูกส่งไปยังเซิร์ฟเวอร์เพื่อประมวลผล และเมื่อเข้าสู่ระบบจะถูกเก็บไว้ในประวัติแชทของคุณ
        </p>
          </div>

          {me && (
            <div className="ai-composer">
              <form className="ai-form" action={askAiAction}>
                <input
                  name="q"
                  placeholder="พิมพ์คำถามของคุณ…"
                  aria-label="ถามผู้ช่วย"
                  autoComplete="off"
                  enterKeyHint="send"
                />
                <button className="btn primary ai-send" type="submit">
                  ส่ง
                </button>
              </form>

              <p className="ai-hint">พิมพ์เองได้เลย แล้วกด “ส่ง” หรือกด Enter</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
