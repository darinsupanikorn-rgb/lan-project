"use client";

import Link from "@/components/Link";
import { useMemo, useState } from "react";
import Avatar from "@/components/Avatar";
import { timeAgo } from "@/lib/format";
import type { Conversation, UserView } from "@/lib/queries";

/** หน้า /chat — ติดต่อแอดมิน + ช่องค้นหา + แท็บ แชท/หาคนคุย + รายการ */
export default function ChatDirectory({
  convos,
  others,
  showContact,
}: {
  convos: Conversation[];
  others: UserView[];
  showContact: boolean;
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "recent">("recent");

  const q = query.trim().toLowerCase();
  const matchUser = (u: UserView) =>
    !q || u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
  const matchConvo = (c: Conversation) =>
    matchUser(c.user) || c.last.toLowerCase().includes(q);

  const filteredConvos = useMemo(
    () => convos.filter(matchConvo),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [convos, q],
  );
  const filteredOthers = useMemo(
    () => others.filter(matchUser),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [others, q],
  );

  return (
    <div className="cx">
      <h1>แชท</h1>

      {showContact && (
        <Link className="cx-admin" href="/contact">
          <span className="cx-admin-ic" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4.5 13v-1.5a7.5 7.5 0 0 1 15 0V13" />
              <path d="M4.5 13h2.2v5H6a1.5 1.5 0 0 1-1.5-1.5zM19.5 13h-2.2v5h.7a1.5 1.5 0 0 0 1.5-1.5zM18 18c0 1.7-1.6 2.5-4 2.5" />
            </svg>
          </span>
          <span className="cx-main">
            <b>ติดต่อแอดมิน</b>
            <small>ติดปัญหา หรือมีเรื่องอยากถาม ทักได้เลย</small>
          </span>
          <svg className="cx-go" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 6 6 6-6 6" />
          </svg>
        </Link>
      )}

      <label className="cx-search">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4 4" />
        </svg>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหาชื่อหรือ @username"
          aria-label="ค้นหาบทสนทนา"
          autoComplete="off"
        />
      </label>

      <div className="cx-tabs" role="tablist" aria-label="มุมมองรายชื่อ">
        <button type="button" role="tab" aria-selected={tab === "recent"} onClick={() => setTab("recent")}>
          แชท
        </button>
        <button type="button" role="tab" aria-selected={tab === "all"} onClick={() => setTab("all")}>
          หาคนคุย
        </button>
      </div>

      <div className="cx-list" role="tabpanel">
        {tab === "recent"
          ? filteredConvos.map((c) => (
              <Link className={`cx-row ${c.unread > 0 ? "new" : ""}`} href={`/chat/${c.user.username}`} key={c.user.id}>
                <Avatar user={c.user} className="cx-av" />
                <span className="cx-main">
                  <b>{c.user.name}</b>
                  <small>{c.lastMine ? `คุณ: ${c.last}` : c.last}</small>
                </span>
                <span className="cx-side">
                  <time>{timeAgo(c.lastAt).replace("ที่แล้ว", "")}</time>
                  {c.unread > 0 && <i aria-label={`ยังไม่อ่าน ${c.unread} ข้อความ`}>{c.unread > 99 ? "99+" : c.unread}</i>}
                </span>
              </Link>
            ))
          : filteredOthers.map((u) => (
              <Link className="cx-row" href={`/chat/${u.username}`} key={u.id}>
                <Avatar user={u} className="cx-av" />
                <span className="cx-main">
                  <b>{u.name}</b>
                  <small>@{u.username}{u.projects > 0 ? ` · ${u.projects} ผลงาน` : ""}</small>
                </span>
              </Link>
            ))}
        {tab === "recent" && filteredConvos.length === 0 && (
          <div className="cx-empty">
            {q ? (
              <p>ไม่พบแชทที่ตรงกับ “{query.trim()}”</p>
            ) : (
              <>
                <p>ยังไม่มีแชท</p>
                <button type="button" className="btn primary" onClick={() => setTab("all")}>หาคนคุย</button>
              </>
            )}
          </div>
        )}
        {tab === "all" && filteredOthers.length === 0 && (
          <div className="cx-empty"><p>ไม่พบคนที่ตรงกับคำค้น</p></div>
        )}
      </div>
    </div>
  );
}
