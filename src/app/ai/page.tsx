import AiChat, { type AiTurn } from "@/components/AiChat";
import { aiSuggestions } from "@/lib/ai";
import { aiHistory, getProjectsBySlugs } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { localizeProjects } from "@/lib/translate";

export const dynamic = "force-dynamic";

export const metadata = { title: "แชทบอท — Lan Project" };

/** ประวัติในฐานข้อมูลเก็บเป็นข้อความเรียงกัน → จับคู่คำถามกับคำตอบ */
async function loadTurns(userId: string): Promise<AiTurn[]> {
  const history = await aiHistory(userId);
  const projects = new Map(
    (await localizeProjects(await getProjectsBySlugs(history.flatMap((m) => m.meta.projects ?? []), userId))).map((p) => [p.slug, p]),
  );
  const turns: AiTurn[] = [];
  let question: { id: string; q: string } | null = null;
  for (const m of history) {
    if (m.role === "user") {
      question = { id: m.id, q: m.body };
      continue;
    }
    turns.push({
      id: question?.id ?? m.id,
      q: question?.q ?? "",
      answer: {
        text: m.body,
        projects: (m.meta.projects ?? []).flatMap((slug) => {
          const p = projects.get(slug);
          return p
            ? [{ slug: p.slug, title: p.title, tagline: p.tagline, category: p.category, authorName: p.author.name }]
            : [];
        }),
        href: m.meta.href,
        hrefLabel: m.meta.hrefLabel,
        options: m.meta.options ?? [],
        topic: m.meta.topic,
      },
    });
    question = null;
  }
  return turns;
}

export default async function AiPage() {
  const me = await getCurrentUser();

  return (
    <main className="chat-fs ai-fs">
      <div className="chat-fs-inner">
        <AiChat key={me?.id ?? "guest"} initial={me ? await loadTurns(me.id) : []} suggestions={aiSuggestions()} saved={Boolean(me)} />
      </div>
    </main>
  );
}
