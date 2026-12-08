import Link from "next/link";
import { askAiAction, clearAiAction } from "@/app/actions";
import { aiSuggestions, assist } from "@/lib/ai";
import { aiHistory, getProject, type ProjectView } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "ผู้ช่วย AI — Lan Project" };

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

export default async function AiPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const me = await getCurrentUser();
  const { q = "" } = await searchParams;
  const query = q.trim();

  const history = me ? await aiHistory(me.id) : [];
  const preview = !me && query ? await assist(query, null) : null;
  const hasThread = (me && history.length > 0) || Boolean(preview);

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
    <main className="narrow ai-page">
      <header className="ai-head">
        <span className="ai-orb" aria-hidden="true">
          ✦
        </span>
        <div className="ai-head-text">
          <h1 className="page-title">ผู้ช่วย AI</h1>
          <p className="page-sub">
            ถามวิธีใช้ Lan Project หรือเล่าปัญหา แล้วผมช่วยหาโปรเจคที่แก้ได้
          </p>
        </div>
        {me && history.length > 0 && (
          <form action={clearAiAction} className="ai-clear-form">
            <button className="btn soft ai-clear" type="submit">
              ล้างแชท
            </button>
          </form>
        )}
      </header>

      {!hasThread && (
        <section className="ai-hero">
          <p className="ai-hello">สวัสดีครับ 👋 อยากให้ช่วยอะไร?</p>

          {me ? (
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
          ) : (
            <div className="ai-cards">
              {suggestions.map((s) => (
                <Link className="ai-card" href={`/ai?q=${encodeURIComponent(s)}`} key={s}>
                  <b>{s}</b>
                  <span>{CARD_NOTES[s] ?? "ถามผู้ช่วย"}</span>
                </Link>
              ))}
            </div>
          )}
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

          {preview && (
            <>
              <div className="ai-bubble me">{query}</div>
              <div className="ai-bubble bot">
                <span className="ai-who">
                  <i className="ai-mini" aria-hidden="true">✦</i> ผู้ช่วย
                </span>
                <p>{preview.text}</p>

                {preview.projects.length > 0 && (
                  <div className="ai-projects">
                    {preview.projects.map((p) => (
                      <Link className="ai-project" href={`/p/${p.slug}`} key={p.slug}>
                        <b>{p.title}</b>
                        <span>{p.tagline}</span>
                        <em>
                          โดย {p.author.name} · {p.category}
                        </em>
                      </Link>
                    ))}
                  </div>
                )}

                {preview.href && <GoLink href={preview.href} label={preview.hrefLabel ?? "ไปต่อ"} />}

                {preview.options && preview.options.length > 0 && (
                  <div className="ai-opts">
                    {preview.options.map((o) => (
                      <Link className="q-chip" key={o.q} href={`/ai?q=${encodeURIComponent(o.q)}`}>
                        {o.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          <div id="latest" />
        </div>
      )}

      <div className="ai-composer">
        {me ? (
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
        ) : (
          <form className="ai-form" action="/ai" method="get">
            <input
              name="q"
              defaultValue={query}
              placeholder="พิมพ์คำถามของคุณ… เช่น “ลงโปรเจคยังไง”"
              aria-label="ถามผู้ช่วย"
              autoComplete="off"
              enterKeyHint="send"
            />
            <button className="btn primary ai-send" type="submit">
              ถาม
            </button>
          </form>
        )}

        <p className="ai-hint">
          {me
            ? "พิมพ์เองได้เลย แล้วกด “ส่ง” หรือกด Enter"
            : "ดูประวัติย้อนหลังได้เมื่อเข้าสู่ระบบ"}
        </p>
      </div>

      <p className="ai-note">
        ผู้ช่วยนี้ตอบจากคู่มือการใช้งานและคลังโปรเจคในเครื่อง — ไม่ส่งข้อมูลออกนอกเครื่องคุณ
      </p>
    </main>
  );
}
